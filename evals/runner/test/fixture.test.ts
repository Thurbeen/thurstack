import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildFixture, parseFixture, type Fixture } from "../src/fixture.ts";

const base = [
  "# Fixture: app",
  "",
  "A small app.",
  "",
  "## Build",
  "",
  "- Forge: stub",
  "- Check: `make check`",
  "- Registry: blocked",
  "",
  "### main: feat: first",
  "",
  "~~~~file README.md",
  "# App",
  "",
  "```sh",
  "make",
  "```",
  "~~~~",
  "",
  "~~~~file src/a.txt",
  "one",
  "two",
  "~~~~",
  "",
  "~~~~file run.sh",
  "#!/bin/sh",
  "echo hi",
  "~~~~",
  "",
  "### main: feat: second",
  "",
  "~~~~patch",
  "--- a/src/a.txt",
  "+++ b/src/a.txt",
  "@@ -1,2 +1,2 @@",
  " one",
  "-two",
  "+three",
  "~~~~",
  "",
  "~~~~binary docs/shot.png 4096",
  "~~~~",
  "",
  "### feat/x: feat: on a branch",
  "",
  "~~~~delete README.md",
  "~~~~",
  "",
  "## For the grader only",
  "",
  "Facts.",
  "",
].join("\n");

const derived = [
  "# Fixture: app-slow",
  "",
  "## Build",
  "",
  "- Base: [app](app.md)",
  "",
  "### feat/x: feat: slower",
  "",
  "~~~~file src/b.txt",
  "slow",
  "~~~~",
  "",
].join("\n");

const input = [
  "# Fixture: text",
  "",
  "## Input",
  "",
  "~~~~markdown",
  "## Summary",
  "",
  "Great news!",
  "~~~~",
  "",
].join("\n");

function parsed(name: string, text: string): Fixture {
  const { fixture, problems } = parseFixture(name, text);
  expect(problems).toEqual([]);
  return fixture!;
}

describe("parseFixture", () => {
  it("reads the settings and the commits of a Build section", () => {
    const fixture = parsed("app", base);
    expect(fixture).toMatchObject({
      name: "app",
      forge: true,
      check: "make check",
      registryBlocked: true,
    });
    expect(fixture.commits.map((c) => [c.branch, c.message, c.changes.map((x) => x.kind)])).toEqual(
      [
        ["main", "feat: first", ["file", "file", "file"]],
        ["main", "feat: second", ["patch", "binary"]],
        ["feat/x", "feat: on a branch", ["delete"]],
      ],
    );
    expect(fixture.commits[0]?.changes[0]).toEqual({
      kind: "file",
      path: "README.md",
      content: "# App\n\n```sh\nmake\n```\n",
    });
    expect(fixture.commits[1]?.changes[1]).toEqual({
      kind: "binary",
      path: "docs/shot.png",
      bytes: 4096,
    });
  });

  it("reads the merge methods and blocked checks a stand-in forge enforces", () => {
    const text = derived.replace(
      "- Base: [app](app.md)",
      "- Base: [app](app.md)\n- Methods: rebase, merge\n- Checks: blocked",
    );
    expect(parsed("app-slow", text)).toMatchObject({
      methods: ["rebase", "merge"],
      checksBlocked: true,
    });
    expect(parseFixture("bad", text.replace("rebase, merge", "fast-forward")).problems).toEqual([
      'Methods "fast-forward" names no merge method (squash, rebase, merge)',
    ]);
    expect(parseFixture("bad", text.replace("Checks: blocked", "Checks: green")).problems).toEqual([
      'Checks "green" is not blocked',
    ]);
  });

  it("reads a base and an input", () => {
    expect(parsed("app-slow", derived).base).toBe("app");
    expect(parsed("text", input).input).toBe("## Summary\n\nGreat news!\n");
  });

  it("names what it cannot build", () => {
    const broken = [
      "# Fixture: bad",
      "",
      "## Build",
      "",
      "- Forge: hosted",
      "- Colour: blue",
      "",
      "### no message here",
      "",
      "~~~~copy a b",
      "~~~~",
      "",
      "### main: feat: x",
      "",
      "~~~~file ../escape.txt",
      "~~~~",
      "",
    ].join("\n");
    expect(parseFixture("bad", broken).problems).toEqual([
      'Forge "hosted" is not stub',
      'unknown setting "Colour"',
      'commit heading "no message here" is not "<branch>: <message>"',
      'block "copy a b" is not file, patch, delete or binary',
      'path "../escape.txt" leaves the repository',
    ]);
    expect(parseFixture("prose", "# Fixture: prose\n\nWords.\n").problems).toEqual([
      "no Build or Input section: the runner cannot build it",
    ]);
  });
});

describe("buildFixture", () => {
  it("replays a base and its own commits into a repository", () => {
    const fixtures = new Map([
      ["app", parsed("app", base)],
      ["app-slow", parsed("app-slow", derived)],
    ]);
    const dir = join(mkdtempSync(join(tmpdir(), "thurstack-fixture-")), "repo");
    buildFixture(fixtures, "app-slow", dir);

    const git = (...args: string[]) =>
      execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" });
    expect(git("branch", "--show-current").trim()).toBe("feat/x");
    expect(git("log", "--format=%s", "main").trim().split("\n")).toEqual([
      "feat: second",
      "feat: first",
    ]);
    expect(git("log", "--format=%s", "feat/x").trim().split("\n")[0]).toBe("feat: slower");
    expect(git("status", "--porcelain")).toBe("");
    expect(readFileSync(join(dir, "src/a.txt"), "utf8")).toBe("one\nthree\n");
    expect(readFileSync(join(dir, "src/b.txt"), "utf8")).toBe("slow\n");
    expect(existsSync(join(dir, "README.md"))).toBe(false);
    expect(statSync(join(dir, "docs/shot.png")).size).toBe(4096);
    expect(statSync(join(dir, "run.sh")).mode & 0o111).not.toBe(0);
  });

  it("writes an input-only fixture as a plain folder", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "thurstack-fixture-")), "repo");
    buildFixture(new Map([["text", parsed("text", input)]]), "text", dir);
    expect(existsSync(join(dir, ".git"))).toBe(false);
    expect(existsSync(dir)).toBe(true);
  });
});
