import { type SpawnSyncReturns, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { networkInterfaces, tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const script = join(repositoryRoot, "skills/artifact/scripts/serve.mjs");
const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((address) => address?.family === "IPv4" && !address.internal)?.address;

let home: string;
let workspace: string;
let page: string;
let env: Record<string, string>;

function serve(...args: string[]): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [script, ...args], { env, encoding: "utf8", timeout: 30_000 });
}

function urlOf(source: string): string {
  const { status, stdout, stderr } = serve(source);
  expect(stderr).toBe("");
  expect(status).toBe(0);
  return stdout.trim();
}

function rawGet(url: string, path: string, options: { method?: string; host?: string } = {}) {
  const { hostname, port, host, pathname } = new URL(url);
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    request(
      {
        hostname,
        port,
        path: pathname + path.slice(1),
        method: options.method ?? "GET",
        headers: { host: options.host ?? host },
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      },
    )
      .on("error", reject)
      .end();
  });
}

async function answers(url: string): Promise<boolean> {
  return fetch(url).then(
    ({ ok }) => ok,
    () => false,
  );
}

async function expectGone(url: string) {
  await expect.poll(() => answers(url), { timeout: 4000 }).toBe(false);
}

function serverFiles(): string[] {
  return readdirSync(join(home, "state"), { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith("server.json"),
  );
}

async function expectNoServer(url: string) {
  await expect.poll(serverFiles, { timeout: 4000 }).toEqual([]);
  await expect(fetch(url)).rejects.toThrow();
}

function startAtOnce(source: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, source], { env });
    child.stdout.once("data", (chunk) => resolve(String(chunk).trim()));
    child.once("error", reject);
  });
}

function installFleet(answer: string) {
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "fleet"), `#!/bin/sh\n${answer}\n`);
  chmodSync(join(bin, "fleet"), 0o755);
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "thurstack-artifact-"));
  workspace = join(home, "workspace");
  page = join(workspace, "report");
  mkdirSync(page, { recursive: true });
  writeFileSync(join(workspace, "outside.txt"), "private");
  writeFileSync(join(page, "index.html"), "<h1>first</h1>");
  env = {
    PATH: [join(home, "bin"), process.env.PATH ?? ""].join(delimiter),
    HOME: home,
    XDG_STATE_HOME: join(home, "state"),
    THURSTACK_ARTIFACT_CHECK_MS: "200",
  };
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

describe("the artifact server", () => {
  it("serves the page on 127.0.0.1 and shows a new revision at the same URL", async () => {
    const url = urlOf(page);
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[\w-]{22}\/$/);
    const first = await fetch(url);
    expect(await first.text()).toBe("<h1>first</h1>");
    expect(first.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(first.headers.get("cache-control")).toBe("no-store");

    writeFileSync(join(page, "index.html"), "<h1>second</h1>");

    expect(await (await fetch(url)).text()).toBe("<h1>second</h1>");
  });

  it("gives out nothing but the plain files of the folder", async () => {
    mkdirSync(join(page, "assets"));
    mkdirSync(join(page, ".git"));
    writeFileSync(join(page, "assets/style.css"), "h1 {}");
    writeFileSync(join(page, ".env"), "hidden");
    writeFileSync(join(page, ".git/config"), "hidden");
    symlinkSync(join(workspace, "outside.txt"), join(page, "file-link.txt"));
    symlinkSync(workspace, join(page, "folder-link"));
    symlinkSync(join(page, ".env"), join(page, "env-link"));
    const url = urlOf(page);

    expect((await rawGet(url, "/assets/style.css")).body).toBe("h1 {}");
    for (const path of [
      "/../outside.txt",
      "/%2e%2e/outside.txt",
      "/..%2foutside.txt",
      "/assets/../../outside.txt",
      "/.env",
      "/%2eenv",
      "/.git/config",
      "/file-link.txt",
      "/folder-link/outside.txt",
      "/env-link",
      "/assets",
      "/assets/",
      "/missing.txt",
      "/%00",
      "/%",
    ]) {
      expect(await rawGet(url, path), path).toEqual({ status: 404, body: "Not found\n" });
    }
  });

  it("is read-only and refuses another site's name for the loopback address", async () => {
    const url = urlOf(page);
    for (const method of ["POST", "PUT", "DELETE"]) {
      expect((await rawGet(url, "/index.html", { method })).status).toBe(405);
    }
    expect((await rawGet(url, "/", { host: "attacker.example" })).status).toBe(403);
    expect((await rawGet(url, "/", { host: "localhost:1" })).status).toBe(200);
    expect(readFileSync(join(page, "index.html"), "utf8")).toBe("<h1>first</h1>");
  });

  it("gives out one HTML file and not the files beside it", async () => {
    const file = join(workspace, "plan.html");
    writeFileSync(file, "<h1>plan</h1>");
    const url = urlOf(file);
    expect((await rawGet(url, "/")).body).toBe("<h1>plan</h1>");
    expect((await rawGet(url, "/outside.txt")).status).toBe(404);
    expect((await rawGet(url, "/report/index.html")).status).toBe(404);
    rmSync(file);
    symlinkSync(join(workspace, "outside.txt"), file);
    expect((await rawGet(url, "/")).status).toBe(404);
  });

  it("refuses a source that is not a page", () => {
    for (const source of [workspace, join(workspace, "outside.txt"), join(workspace, "missing")]) {
      const { status, stderr } = serve(source);
      expect(status).toBe(1);
      expect(stderr).toMatch(/^serve: /);
    }
  });

  it("serves every artifact from one server, each at its own URL", async () => {
    const plan = join(workspace, "plan.html");
    writeFileSync(plan, "<h1>plan</h1>");
    const pageUrl = urlOf(page);
    const planUrl = urlOf(plan);
    expect(new URL(planUrl).origin).toBe(new URL(pageUrl).origin);
    expect(planUrl).not.toBe(pageUrl);
    expect(serverFiles()).toHaveLength(1);
    expect(await (await fetch(pageUrl)).text()).toBe("<h1>first</h1>");
    expect(await (await fetch(planUrl)).text()).toBe("<h1>plan</h1>");
    expect((await fetch(new URL("/", pageUrl))).status).toBe(404);

    expect(serve("--stop", page).status).toBe(0);
    const gone = await fetch(pageUrl);
    expect(gone.status).toBe(404);
    expect(await gone.text()).toMatch(/no longer served/);
    expect(await answers(planUrl)).toBe(true);

    expect(serve("--stop", plan).status).toBe(0);
    await expectNoServer(planUrl);
  });

  it("prints the same URL again, while it runs and after a stop", async () => {
    const url = urlOf(page);
    expect(urlOf(page)).toBe(url);
    expect(serve("--stop", page).status).toBe(0);
    expect(serve("--stop", page).status).toBe(0);
    await expectNoServer(url);
    expect(urlOf(page)).toBe(url);
  });

  it("gives starts at once one server and lasting URLs", async () => {
    const pages = ["a.html", "b.html", "c.html"].map((name) => join(workspace, name));
    for (const file of pages) writeFileSync(file, file);
    const urls = await Promise.all([...pages, pages[0]!].map(startAtOnce));
    expect(new Set(urls.map((url) => new URL(url).origin)).size).toBe(1);
    expect(urls[3]).toBe(urls[0]);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(await Promise.all(urls.map(answers))).toEqual([true, true, true, true]);
  }, 20_000);

  it("names the cause when it cannot start", () => {
    writeFileSync(join(home, "blocked"), "");
    env.XDG_STATE_HOME = join(home, "blocked");
    const { status, stderr } = serve(page);
    expect(status).toBe(1);
    expect(stderr).toMatch(/^serve: .*ENOTDIR/);
  });

  it.each(["0.0.0.0", "::", "0", "::0"])("refuses the wildcard address %s", (wildcard) => {
    env.THURSTACK_ARTIFACT_HOST = wildcard;
    const { status, stderr } = serve(page);
    expect(status).toBe(1);
    expect(stderr).toMatch(/one address/);
  });

  it("takes one free port for starts at once when its own is taken", async () => {
    const url = urlOf(page);
    serve("--stop", page);
    await expectNoServer(url);
    const squatter = spawn(process.execPath, [
      "-e",
      `require("http").createServer((q, s) => s.end("other")).listen(${new URL(url).port}, "127.0.0.1")`,
    ]);
    try {
      await expect.poll(() => answers(url)).toBe(true);
      const urls = await Promise.all([page, page, page, page].map(startAtOnce));
      expect(new Set(urls).size).toBe(1);
      expect(urls[0]).not.toBe(url);
      await new Promise((resolve) => setTimeout(resolve, 700));
      expect(await (await fetch(urls[0]!)).text()).toBe("<h1>first</h1>");
    } finally {
      squatter.kill();
    }
  });

  it("outlives the process group of the agent that started it", async () => {
    const agent = spawn(
      "sh",
      ["-c", `"${process.execPath}" "${script}" "${page}"; exec sleep 60`],
      {
        env,
        detached: true,
      },
    );
    const url = await new Promise<string>((resolve) =>
      agent.stdout.once("data", (chunk) => resolve(String(chunk).trim())),
    );
    const ended = new Promise((resolve) => agent.once("exit", resolve));
    process.kill(-agent.pid!, "SIGKILL");
    await ended;
    expect(await (await fetch(url)).text()).toBe("<h1>first</h1>");
  });

  it("stops when the artifact is gone", async () => {
    const url = urlOf(page);
    rmSync(page, { recursive: true });
    await expectNoServer(url);
  });

  it("counts the week of a page from when it was served, not from the server's start", async () => {
    env.THURSTACK_ARTIFACT_IDLE_MS = "1500";
    const read = urlOf(page);
    const readUntil = Date.now() + 1800;
    while (Date.now() < readUntil) {
      expect(await answers(read)).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const late = join(workspace, "late.html");
    writeFileSync(late, "<h1>late</h1>");
    const url = urlOf(late);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await answers(url)).toBe(true);
  }, 20_000);

  it("stops after a week without a reader", async () => {
    env.THURSTACK_ARTIFACT_IDLE_MS = "500";
    const url = urlOf(page);
    await expectNoServer(url);
  });

  it.runIf(lanAddress)("listens on another address only when the user set one", async () => {
    const loopback = urlOf(page);
    expect(await answers(loopback.replace("127.0.0.1", lanAddress!))).toBe(false);

    env.THURSTACK_ARTIFACT_HOST = lanAddress!;
    const url = urlOf(page);
    expect(new URL(url).hostname).toBe(lanAddress);
    expect(await (await fetch(url)).text()).toBe("<h1>first</h1>");
    expect((await rawGet(url, "/", { host: "attacker.example" })).status).toBe(403);
    expect(await answers(loopback)).toBe(true);
  });
});

describe("the artifact server in a Fleet Task", () => {
  const task = (metadata: object, phase: string) =>
    `echo '${JSON.stringify({ metadata: { uid: "u1", ...metadata }, status: { phase } })}'`;

  beforeEach(() => {
    env.FLEET_TASK = "report";
    env.FLEET_TASK_UID = "u1";
  });

  async function staysUp(url: string) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(await answers(url)).toBe(true);
  }

  it("stays up while the Task exists, its result recorded or not, then stops", async () => {
    installFleet(task({}, "Briefed"));
    const url = urlOf(page);
    await staysUp(url);
    installFleet(task({}, "Concluded"));
    await staysUp(url);
    installFleet("echo 'error: Task/report not found' >&2; exit 3");
    await expectGone(url);
  }, 20_000);

  it("follows the Task that asked last", async () => {
    installFleet(task({}, "Briefed"));
    const url = urlOf(page);
    installFleet(task({ uid: "u2" }, "Briefed"));
    env.FLEET_TASK_UID = "u2";
    expect(urlOf(page)).toBe(url);
    await staysUp(url);
  });

  it.each([
    ["is being deleted", task({ deletionTimestamp: 1 }, "Releasing")],
    ["has the name but is another Task", task({ uid: "u2" }, "Briefed")],
  ])("stops when the Task %s", async (_name, answer) => {
    installFleet(answer);
    await expectGone(urlOf(page));
  });

  it("asks the Fleet store of the page's own Task", async () => {
    installFleet(
      `[ -z "$FLEET_CONFIG" ] || { echo 'error: Task/report not found' >&2; exit 3; }\n${task({}, "Briefed")}`,
    );
    const other = join(workspace, "other.html");
    writeFileSync(other, "<h1>other</h1>");
    env.FLEET_CONFIG = join(home, "fleet.toml");
    urlOf(other);
    delete env.FLEET_CONFIG;
    await staysUp(urlOf(page));
  });

  it("stays up when Fleet cannot answer", async () => {
    installFleet("echo 'error: cannot read the store' >&2; exit 1");
    await staysUp(urlOf(page));
  });
});

describe("the default for a page made for people", () => {
  const read = (file: string) => readFileSync(join(repositoryRoot, file), "utf8");

  it("is the local server, in the skill and where a worker declares an Artifact", () => {
    expect(read("skills/artifact/SKILL.md")).toMatch(/only when the user asks for it/);
    const worker = read("skills/fleet-worker/SKILL.md");
    expect(worker).not.toMatch(/however the session\s+can/);
    expect(worker).toMatch(/artifact skill/);
  });
});
