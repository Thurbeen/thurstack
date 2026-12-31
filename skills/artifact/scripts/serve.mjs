#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { isIPv6 } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const usage = "usage: serve.mjs [--stop] <folder with an index.html, or one .html file>";
const loopback = "127.0.0.1";
const loopbackNames = [loopback, "localhost", "[::1]"];
const wildcards = ["0.0.0.0", "[::]"];
const address = process.env.THURSTACK_ARTIFACT_HOST || loopback;
const urlHost = URL.parse(`http://${isIPv6(address) ? `[${address}]` : address}`)?.hostname;
const servedNames = loopbackNames.includes(urlHost) ? loopbackNames : [urlHost];
const taskUid = process.env.FLEET_TASK_UID;
const checkEveryMs = Number(process.env.THURSTACK_ARTIFACT_CHECK_MS) || 60_000;
const idleLimitMs = Number(process.env.THURSTACK_ARTIFACT_IDLE_MS) || 7 * 24 * 60 * 60 * 1000;
const startLimitMs = 10_000;
const recordLimitMs = 1000;
const idHeader = "x-artifact-server";
const fleetNotFound = 3;
const stateFolder = join(
  process.env.XDG_STATE_HOME || join(homedir(), ".local/state"),
  "thurstack/artifacts",
);
const mediaTypes = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".htm": "text/html; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".md": "text/plain; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function digest(source) {
  return createHash("sha256").update(source).digest();
}

function keyOf(source) {
  return digest(source).toString("hex").slice(0, 16);
}

function stateFile(source) {
  return join(stateFolder, `${keyOf(source)}.json`);
}

function usualPort(source) {
  return 20_000 + (digest(source).readUInt32BE() % 10_000);
}

function readState(source) {
  try {
    return JSON.parse(readFileSync(stateFile(source), "utf8"));
  } catch {
    return undefined;
  }
}

async function serverIdAt(url) {
  try {
    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(2000) });
    return response.headers.get(idHeader);
  } catch {
    return undefined;
  }
}

async function runningServer(source) {
  const state = readState(source);
  return state && (await serverIdAt(state.url)) === state.id ? state : undefined;
}

function pageAt(path) {
  if (!path) throw new Error(usage);
  if (!existsSync(path)) throw new Error(`${path} does not exist`);
  const source = realpathSync(path);
  if (statSync(source).isDirectory()) {
    if (!existsSync(join(source, "index.html"))) throw new Error(`${path} has no index.html`);
  } else if (!/^[^.].*\.html?$/i.test(basename(source))) {
    throw new Error(`${path} is not an HTML page`);
  }
  return source;
}

async function start(source) {
  const running = await runningServer(source);
  if (running?.address === address && running.taskUid === taskUid) return running.url;
  if (running) await stopServer(source, running);
  mkdirSync(stateFolder, { recursive: true, mode: 0o700 });
  spawn(process.execPath, [fileURLToPath(import.meta.url), "--foreground", source], {
    cwd: homedir(),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
  const deadline = Date.now() + startLimitMs;
  while (Date.now() < deadline) {
    const started = await runningServer(source);
    if (started) return started.url;
    await sleep(50);
  }
  throw new Error(`no server started on ${address}`);
}

async function stopServer(source, { id, pid }) {
  try {
    process.kill(pid);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
  while ((await runningServer(source))?.id === id) await sleep(50);
  if (readState(source)?.id === id) rmSync(stateFile(source), { force: true });
}

async function stop(source) {
  const running = await runningServer(source);
  if (running) await stopServer(source, running);
}

async function isRecorded(source, id) {
  const deadline = Date.now() + recordLimitMs;
  while (readState(source)?.id !== id) {
    if (Date.now() > deadline) return false;
    await sleep(50);
  }
  return true;
}

function isHidden(path) {
  return path.split(/[\\/]/).some((name) => name.startsWith("."));
}

async function readPlainFile(root, path) {
  const wanted = join(root, path);
  const real = await realpath(wanted);
  for (const inside of [relative(root, wanted), relative(root, real)]) {
    if (isAbsolute(inside) || isHidden(inside)) throw new Error("not given out");
  }
  if (!statSync(real).isFile()) throw new Error("not a file");
  return { body: await readFile(real), type: mediaTypes[extname(real).toLowerCase()] };
}

function fileOf(source, isFolder, url) {
  const path = decodeURIComponent(url.split("?")[0]);
  if (isFolder) return readPlainFile(source, path.endsWith("/") ? `${path}index.html` : path);
  if (path !== "/" || realpathSync(source) !== source) throw new Error("not the page");
  return readPlainFile(dirname(source), basename(source));
}

function isOtherSite(host = "") {
  return !servedNames.includes(host.toLowerCase().replace(/:\d+$/, ""));
}

async function answer(source, isFolder, { method, url, headers }) {
  if (method !== "GET" && method !== "HEAD") return { status: 405, body: "Read-only\n" };
  if (isOtherSite(headers.host)) return { status: 403, body: "Unknown host\n" };
  try {
    return { status: 200, ...(await fileOf(source, isFolder, url)) };
  } catch {
    return { status: 404, body: "Not found\n", type: mediaTypes[".txt"] };
  }
}

function taskIsGone() {
  const { FLEET_TASK: task, FLEET_TASK_UID: uid } = process.env;
  if (!task) return Promise.resolve(false);
  return new Promise((resolve) => {
    const options = { timeout: 10_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true };
    execFile("fleet", ["get", "task", task], options, (error, stdout, stderr) => {
      if (error) return resolve(error.code === fleetNotFound && /not found/.test(stderr));
      try {
        const { metadata } = JSON.parse(stdout);
        resolve(Boolean(metadata.deletionTimestamp) || (Boolean(uid) && metadata.uid !== uid));
      } catch {
        resolve(false);
      }
    });
  });
}

async function runInForeground(source) {
  const id = `${keyOf(source)}.${randomUUID()}`;
  const urlAt = (port) => `http://${urlHost}:${port}/`;
  const isFolder = statSync(source).isDirectory();
  let lastRead = Date.now();

  const server = createServer(async (request, response) => {
    lastRead = Date.now();
    const { status, body, type } = await answer(source, isFolder, request);
    response.writeHead(status, {
      "cache-control": "no-store",
      "content-length": Buffer.byteLength(body),
      "content-type": type ?? "application/octet-stream",
      "x-content-type-options": "nosniff",
      [idHeader]: id,
    });
    response.end(request.method === "HEAD" ? undefined : body);
  });

  server.once("error", async () => {
    const holder = await serverIdAt(urlAt(usualPort(source)));
    const isSamePage = holder?.startsWith(`${keyOf(source)}.`);
    if (isSamePage && (await isRecorded(source, holder))) process.exit();
    server.listen(0, address);
  });
  await new Promise((resolve) => {
    server.once("listening", resolve);
    server.listen(usualPort(source), address);
  });
  const url = urlAt(server.address().port);
  const state = { id, pid: process.pid, address, taskUid, url };
  writeFileSync(stateFile(source), JSON.stringify(state), { mode: 0o600 });

  while (true) {
    await sleep(checkEveryMs);
    const isCurrent = readState(source)?.id === id;
    const isIdle = Date.now() - lastRead > idleLimitMs;
    if (isCurrent && !isIdle && existsSync(source) && !(await taskIsGone())) continue;
    if (isCurrent) rmSync(stateFile(source), { force: true });
    process.exit();
  }
}

async function main([first, second]) {
  if (!urlHost || wildcards.includes(urlHost))
    throw new Error("THURSTACK_ARTIFACT_HOST must be one address");
  if (first === "--foreground") await runInForeground(second);
  else if (first === "--stop") await stop(pageAt(second));
  else console.log(await start(pageAt(first)));
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`serve: ${error.message}`);
  process.exit(1);
});
