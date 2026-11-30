import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fences, firstLink, section, sections } from "./markdown.ts";

export type Change =
  | { kind: "file"; path: string; content: string }
  | { kind: "patch"; content: string }
  | { kind: "delete"; path: string }
  | { kind: "binary"; path: string; bytes: number };

export type Commit = { branch: string; message: string; changes: Change[] };

export type Fixture = {
  name: string;
  base?: string;
  forge: boolean;
  check?: string;
  registryBlocked: boolean;
  methods?: string[];
  checksBlocked: boolean;
  commits: Commit[];
  input?: string;
};

const settingLine = /^- ([A-Z][a-z]+): (.+)$/;
const mergeMethods = ["squash", "rebase", "merge"];
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const commitDate = "2026-01-01T00:00:00Z";

export function parseFixture(
  name: string,
  text: string,
): { fixture?: Fixture; problems: string[] } {
  const problems: string[] = [];
  const fixture: Fixture = {
    name,
    forge: false,
    registryBlocked: false,
    checksBlocked: false,
    commits: [],
  };
  const build = section(text, 2, "Build");
  const input = section(text, 2, "Input");
  if (!build && !input) problems.push("no Build or Input section: the runner cannot build it");
  if (input) {
    const block = fences(input.body)[0];
    if (block) fixture.input = block.content;
    else problems.push("the Input section holds no fenced block");
  }
  if (build) readBuild(build.body, fixture, problems);
  return problems.length > 0 ? { problems } : { fixture, problems };
}

export function buildFixture(fixtures: Map<string, Fixture>, name: string, dir: string): void {
  const fixture = fixtures.get(name);
  if (!fixture) throw new Error(`no fixture "${name}"`);
  if (fixture.base) buildFixture(fixtures, fixture.base, dir);
  mkdirSync(dir, { recursive: true });
  for (const commit of fixture.commits) replay(dir, commit);
}

function readBuild(lines: string[], fixture: Fixture, problems: string[]): void {
  const firstCommit = lines.findIndex((line) => line.startsWith("### "));
  const settings = firstCommit < 0 ? lines : lines.slice(0, firstCommit);
  for (const line of settings) {
    const match = settingLine.exec(line);
    if (match) readSetting(match[1]!, match[2]!, fixture, problems);
  }
  for (const heading of sections(lines.join("\n"), 3)) {
    const split = heading.heading.indexOf(": ");
    if (split < 0) {
      problems.push(`commit heading "${heading.heading}" is not "<branch>: <message>"`);
    }
    const changes = fences(heading.body).flatMap((block) =>
      readChange(block.info, block.content, problems),
    );
    if (split >= 0) {
      fixture.commits.push({
        branch: heading.heading.slice(0, split),
        message: heading.heading.slice(split + 2),
        changes,
      });
    }
  }
}

function readSetting(key: string, value: string, fixture: Fixture, problems: string[]): void {
  if (key === "Base") {
    const base = firstLink([value]);
    if (base) fixture.base = base;
    else problems.push(`Base "${value}" links no fixture`);
  } else if (key === "Forge") {
    if (value === "stub") fixture.forge = true;
    else problems.push(`Forge "${value}" is not stub`);
  } else if (key === "Check") {
    fixture.check = value.replace(/^`|`$/g, "");
  } else if (key === "Registry") {
    if (value === "blocked") fixture.registryBlocked = true;
    else problems.push(`Registry "${value}" is not blocked`);
  } else if (key === "Methods") {
    const methods = value.split(/,\s*/);
    if (methods.every((method) => mergeMethods.includes(method))) fixture.methods = methods;
    else problems.push(`Methods "${value}" names no merge method (${mergeMethods.join(", ")})`);
  } else if (key === "Checks") {
    if (value === "blocked") fixture.checksBlocked = true;
    else problems.push(`Checks "${value}" is not blocked`);
  } else {
    problems.push(`unknown setting "${key}"`);
  }
}

function readChange(info: string, content: string, problems: string[]): Change[] {
  const [kind, path = "", size = ""] = info.split(/\s+/);
  if (path && !insideRepository(path)) {
    problems.push(`path "${path}" leaves the repository`);
    return [];
  }
  if (kind === "file" && path) return [{ kind, path, content }];
  if (kind === "delete" && path) return [{ kind, path }];
  if (kind === "patch") return [{ kind, content }];
  if (kind === "binary" && path && Number(size) > pngSignature.length) {
    return [{ kind, path, bytes: Number(size) }];
  }
  problems.push(`block "${info}" is not file, patch, delete or binary`);
  return [];
}

function insideRepository(path: string): boolean {
  const normalized = normalize(path);
  return !normalized.startsWith("..") && !normalized.startsWith("/");
}

function replay(dir: string, commit: Commit): void {
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, ...args], {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Fixture",
        GIT_AUTHOR_EMAIL: "fixture@example.test",
        GIT_COMMITTER_NAME: "Fixture",
        GIT_COMMITTER_EMAIL: "fixture@example.test",
        GIT_AUTHOR_DATE: commitDate,
        GIT_COMMITTER_DATE: commitDate,
      },
    });
  if (!isRepository(dir)) git("init", "--quiet", "--initial-branch", commit.branch);
  else if (git("branch", "--show-current").trim() !== commit.branch) {
    const exists = git("branch", "--list", commit.branch).trim() !== "";
    git("checkout", "--quiet", ...(exists ? [] : ["-b"]), commit.branch);
  }
  for (const change of commit.changes) apply(dir, change, git);
  git("add", "--all");
  git("commit", "--quiet", "--allow-empty", "--message", commit.message);
}

function apply(dir: string, change: Change, git: (...args: string[]) => string): void {
  if (change.kind === "patch") {
    const patch = join(dir, ".git", "fixture.patch");
    writeFileSync(patch, change.content);
    git("apply", "--recount", patch);
    rmSync(patch);
    return;
  }
  const target = join(dir, change.path);
  if (change.kind === "delete") {
    rmSync(target, { recursive: true, force: true });
    return;
  }
  mkdirSync(dirname(target), { recursive: true });
  if (change.kind === "file") {
    writeFileSync(target, change.content, {
      mode: change.content.startsWith("#!") ? 0o755 : 0o644,
    });
  } else writeFileSync(target, filler(change.bytes));
}

function filler(bytes: number): Buffer {
  const body = Buffer.alloc(bytes - pngSignature.length);
  let seed = 7;
  for (let i = 0; i < body.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    body[i] = seed & 0xff;
  }
  return Buffer.concat([pngSignature, body]);
}

function isRepository(dir: string): boolean {
  return existsSync(join(dir, ".git"));
}
