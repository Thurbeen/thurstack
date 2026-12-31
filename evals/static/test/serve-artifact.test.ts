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
  const { hostname, port, host } = new URL(url);
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    request(
      {
        hostname,
        port,
        path,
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
    () => true,
    () => false,
  );
}

async function expectGone(url: string) {
  await expect.poll(() => answers(url), { timeout: 4000 }).toBe(false);
}

function stateFiles(): string[] {
  return readdirSync(join(home, "state/thurstack/artifacts"));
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
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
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

  it("runs once for each artifact and keeps its URL after a stop", async () => {
    const url = urlOf(page);
    expect(urlOf(page)).toBe(url);
    expect(stateFiles()).toHaveLength(1);

    expect(serve("--stop", page).status).toBe(0);
    expect(await answers(url)).toBe(false);
    expect(stateFiles()).toEqual([]);
    expect(serve("--stop", page).status).toBe(0);

    expect(urlOf(page)).toBe(url);
  });

  it("gives two starts at once one server and one lasting URL", async () => {
    const usual = urlOf(page);
    serve("--stop", page);
    const start = () =>
      new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, [script, page], { env });
        child.stdout.once("data", (chunk) => resolve(String(chunk).trim()));
        child.once("error", reject);
      });
    expect(await Promise.all([start(), start(), start()])).toEqual([usual, usual, usual]);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(await answers(usual)).toBe(true);
  }, 20_000);

  it("starts beside a server of the same page that another state folder holds", async () => {
    const first = urlOf(page);
    env.XDG_STATE_HOME = join(home, "other-state");
    const second = urlOf(page);
    expect(second).not.toBe(first);
    expect(await answers(first)).toBe(true);
    expect(await answers(second)).toBe(true);
  });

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

  it("takes a free port when its own is taken", async () => {
    const url = urlOf(page);
    serve("--stop", page);
    const squatter = spawn(process.execPath, [
      "-e",
      `require("http").createServer((q, s) => s.end("other")).listen(${new URL(url).port}, "127.0.0.1")`,
    ]);
    try {
      await expect.poll(() => answers(url)).toBe(true);
      const other = urlOf(page);
      expect(other).not.toBe(url);
      expect(await (await fetch(other)).text()).toBe("<h1>first</h1>");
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
    await expectGone(url);
    expect(stateFiles()).toEqual([]);
  });

  it("stops after a week without a reader", async () => {
    env.THURSTACK_ARTIFACT_IDLE_MS = "500";
    const url = urlOf(page);
    await expect.poll(stateFiles, { timeout: 4000 }).toEqual([]);
    await expectGone(url);
  });

  it.runIf(lanAddress)("listens on another address only when the user set one", async () => {
    const loopback = urlOf(page);
    expect(await answers(loopback.replace("127.0.0.1", lanAddress!))).toBe(false);

    env.THURSTACK_ARTIFACT_HOST = lanAddress!;
    const url = urlOf(page);
    expect(new URL(url).hostname).toBe(lanAddress);
    expect(await (await fetch(url)).text()).toBe("<h1>first</h1>");
    expect((await rawGet(url, "/", { host: "attacker.example" })).status).toBe(403);
    expect(stateFiles()).toHaveLength(1);
    if (loopback !== url) expect(await answers(loopback)).toBe(false);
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
