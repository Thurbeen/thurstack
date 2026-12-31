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
const loopbackNames = new Set([loopback, "localhost"]);
const address = process.env.THURSTACK_ARTIFACT_HOST || loopback;
const checkEveryMs = Number(process.env.THURSTACK_ARTIFACT_CHECK_MS) || 60_000;
const idleLimitMs = Number(process.env.THURSTACK_ARTIFACT_IDLE_MS) || 7 * 24 * 60 * 60 * 1000;
const startLimitMs = 10_000;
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

function fail(message) {
  console.error(`serve: ${message}`);
  process.exit(1);
}

function digest(source) {
  return createHash("sha256").update(source).digest();
}

function stateFile(source) {
  return join(stateFolder, `${digest(source).toString("hex").slice(0, 16)}.json`);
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

async function runningServer(source) {
  const state = readState(source);
  if (!state) return undefined;
  try {
    const response = await fetch(state.url, { method: "HEAD", signal: AbortSignal.timeout(2000) });
    return response.headers.get(idHeader) === state.id ? state : undefined;
  } catch {
    return undefined;
  }
}

function pageAt(path) {
  if (!path) fail(usage);
  if (!existsSync(path)) fail(`${path} does not exist`);
  const source = realpathSync(path);
  if (statSync(source).isDirectory()) {
    if (!existsSync(join(source, "index.html"))) fail(`${path} has no index.html`);
  } else if (!/^[^.].*\.html?$/i.test(basename(source))) {
    fail(`${path} is not an HTML page`);
  }
  return source;
}

async function start(source) {
  const running = await runningServer(source);
  if (running?.address === address) return running.url;
  await stop(source);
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
  return fail(`no server started on ${address}`);
}

async function stop(source) {
  const running = await runningServer(source);
  if (running) process.kill(running.pid);
  while (await runningServer(source)) await sleep(50);
  rmSync(stateFile(source), { force: true });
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
  if (path !== "/") throw new Error("only the page is given out");
  return readPlainFile(dirname(source), basename(source));
}

function isOtherSite(host = "") {
  return address === loopback && !loopbackNames.has(host.replace(/:\d+$/, ""));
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
  const id = randomUUID();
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

  server.once("error", () => server.listen(0, address));
  server.once("listening", () => {
    const host = isIPv6(address) ? `[${address}]` : address;
    const url = `http://${host}:${server.address().port}/`;
    mkdirSync(stateFolder, { recursive: true, mode: 0o700 });
    writeFileSync(stateFile(source), JSON.stringify({ id, pid: process.pid, address, url }), {
      mode: 0o600,
    });
  });
  server.listen(usualPort(source), address);

  while (true) {
    await sleep(checkEveryMs);
    const isCurrent = readState(source)?.id === id;
    const isIdle = Date.now() - lastRead > idleLimitMs;
    if (isCurrent && !isIdle && existsSync(source) && !(await taskIsGone())) continue;
    if (isCurrent) rmSync(stateFile(source), { force: true });
    process.exit();
  }
}

const [first, second] = process.argv.slice(2);
if (first === "--foreground") await runInForeground(second);
else if (first === "--stop") await stop(pageAt(second));
else console.log(await start(pageAt(first)));
