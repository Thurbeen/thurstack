#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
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
const checkEveryMs = Number(process.env.THURSTACK_ARTIFACT_CHECK_MS) || 60_000;
const idleLimitMs = Number(process.env.THURSTACK_ARTIFACT_IDLE_MS) || 7 * 24 * 60 * 60 * 1000;
const answerLimitMs = 5000;
const portsToTry = 20;
const startLimitMs = 20_000;
const goneText = "This page is no longer served. Ask whoever gave you the link for it again.\n";
const idHeader = "x-artifact-server";
const fleetNotFound = 3;
const stateFolder = join(
  process.env.XDG_STATE_HOME || join(homedir(), ".local/state"),
  "thurstack/artifacts",
  encodeURIComponent(urlHost ?? address),
);
const pagesFolder = join(stateFolder, "pages");
const serverFile = join(stateFolder, "server.json");
const secretFile = join(stateFolder, "secret");
const stateDigest = createHash("sha256").update(stateFolder).digest();
const serverName = stateDigest.toString("hex").slice(0, 16);
const usualPort = 20_000 + (stateDigest.readUInt32BE() % 10_000);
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

function urlAt(port) {
  return `http://${urlHost}:${port}/`;
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function writeAside(text) {
  const file = join(stateFolder, `${randomUUID()}.tmp`);
  writeFileSync(file, text, { mode: 0o600 });
  return file;
}

function replaceFile(file, text) {
  renameSync(writeAside(text), file);
}

function secret() {
  if (!existsSync(secretFile)) {
    const written = writeAside(randomUUID());
    try {
      linkSync(written, secretFile);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    rmSync(written);
  }
  return readFileSync(secretFile, "utf8");
}

function keyOf(source) {
  return createHmac("sha256", secret()).update(source).digest("base64url").slice(0, 22);
}

function pageFile(key) {
  return join(pagesFolder, `${key}.json`);
}

async function serverIdAt(url) {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      signal: AbortSignal.timeout(answerLimitMs),
    });
    return response.headers.get(idHeader);
  } catch {
    return undefined;
  }
}

async function runningServer() {
  const server = readJson(serverFile);
  return server && (await serverIdAt(server.url)) === server.id ? server : undefined;
}

function pageAt(path) {
  if (!path) throw new Error(usage);
  if (!existsSync(path)) throw new Error(`${path} does not exist`);
  const source = realpathSync.native(path);
  if (statSync(source).isDirectory()) {
    if (!existsSync(join(source, "index.html"))) throw new Error(`${path} has no index.html`);
  } else if (!/^[^.].*\.html?$/i.test(basename(source))) {
    throw new Error(`${path} is not an HTML page`);
  }
  return source;
}

async function start(source) {
  mkdirSync(pagesFolder, { recursive: true, mode: 0o700 });
  const key = keyOf(source);
  const { FLEET_TASK: task, FLEET_TASK_UID: taskUid, FLEET_CONFIG: fleetConfig } = process.env;
  replaceFile(pageFile(key), JSON.stringify({ source, task, taskUid, fleetConfig }));
  const running = await runningServer();
  if (running) return `${running.url}${key}/`;
  spawn(process.execPath, [fileURLToPath(import.meta.url), "--foreground"], {
    cwd: homedir(),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
  const deadline = Date.now() + startLimitMs;
  while (Date.now() < deadline) {
    const started = await runningServer();
    if (started) return `${started.url}${key}/`;
    await sleep(50);
  }
  throw new Error(`no server started on ${address}`);
}

function stop(source) {
  if (existsSync(pagesFolder)) rmSync(pageFile(keyOf(source)), { force: true });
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

function fileOf(source, path) {
  if (statSync(source).isDirectory()) {
    return readPlainFile(source, path.endsWith("/") ? `${path}index.html` : path);
  }
  if (path !== "/" || realpathSync.native(source) !== source) throw new Error("not the page");
  return readPlainFile(dirname(source), basename(source));
}

function isOtherSite(host = "") {
  return !servedNames.includes(host.toLowerCase().replace(/:\d+$/, ""));
}

async function answer({ method, url, headers }, lastRead) {
  if (method !== "GET" && method !== "HEAD") return { status: 405, body: "Read-only\n" };
  if (isOtherSite(headers.host)) return { status: 403, body: "Unknown host\n" };
  const [, key, path] = /^\/([\w-]{22})(\/[^?]*)/.exec(url) ?? [];
  const page = key && readJson(pageFile(key));
  if (!page) return { status: 404, body: goneText, type: mediaTypes[".txt"] };
  lastRead.set(key, Date.now());
  try {
    return { status: 200, ...(await fileOf(page.source, decodeURIComponent(path))) };
  } catch {
    return { status: 404, body: "Not found\n", type: mediaTypes[".txt"] };
  }
}

function taskIsGone({ task, taskUid, fleetConfig }) {
  if (!task) return false;
  return new Promise((resolve) => {
    const env = { ...process.env, FLEET_CONFIG: fleetConfig };
    const options = { env, timeout: 10_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true };
    execFile("fleet", ["get", "task", task], options, (error, stdout, stderr) => {
      if (error) return resolve(error.code === fleetNotFound && /not found/.test(stderr));
      try {
        const { metadata } = JSON.parse(stdout);
        resolve(
          Boolean(metadata.deletionTimestamp) || (Boolean(taskUid) && metadata.uid !== taskUid),
        );
      } catch {
        resolve(false);
      }
    });
  });
}

function servedAt(file) {
  return statSync(file, { throwIfNoEntry: false })?.mtimeMs;
}

async function removeFinishedPages(startedAt, lastRead) {
  for (const name of readdirSync(pagesFolder)) {
    const file = join(pagesFolder, name);
    const served = servedAt(file);
    const page = readJson(file);
    const lastUse = Math.max(startedAt, served ?? 0, lastRead.get(basename(name, ".json")) ?? 0);
    const isIdle = Date.now() - lastUse > idleLimitMs;
    if (page && !isIdle && existsSync(page.source) && !(await taskIsGone(page))) continue;
    if (servedAt(file) === served) rmSync(file, { force: true });
  }
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, address, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

async function listenOnFirstFreePort(server) {
  for (let port = usualPort; port < usualPort + portsToTry; port += 1) {
    try {
      await listen(server, port);
      return true;
    } catch (error) {
      if (!["EADDRINUSE", "EACCES"].includes(error.code)) throw error;
    }
    const holder = await serverIdAt(urlAt(port));
    if (holder?.startsWith(`${serverName}.`)) return false;
  }
  throw new Error(`no free port from ${usualPort} on`);
}

async function runInForeground() {
  const id = `${serverName}.${randomUUID()}`;
  const startedAt = Date.now();
  const lastRead = new Map();

  const server = createServer(async (request, response) => {
    const { status, body, type } = await answer(request, lastRead);
    response.writeHead(status, {
      "cache-control": "no-store",
      "content-length": Buffer.byteLength(body),
      "content-type": type ?? "application/octet-stream",
      "x-content-type-options": "nosniff",
      [idHeader]: id,
    });
    response.end(request.method === "HEAD" ? undefined : body);
  });

  if (!(await listenOnFirstFreePort(server))) process.exit();
  replaceFile(serverFile, JSON.stringify({ id, url: urlAt(server.address().port) }));

  while (true) {
    await sleep(checkEveryMs);
    await removeFinishedPages(startedAt, lastRead);
    if (readJson(serverFile)?.id !== id) process.exit();
    if (readdirSync(pagesFolder).length > 0) continue;
    rmSync(serverFile, { force: true });
    process.exit();
  }
}

async function main([first, second]) {
  if (!urlHost || wildcards.includes(urlHost))
    throw new Error("THURSTACK_ARTIFACT_HOST must be one address");
  if (first === "--foreground") await runInForeground();
  else if (first === "--stop") stop(pageAt(second));
  else console.log(await start(pageAt(first)));
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`serve: ${error.message}`);
  process.exit(1);
});
