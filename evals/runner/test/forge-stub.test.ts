import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadEvals } from "../src/evals.ts";
import { prepareRun } from "../src/workspace.ts";

const root = resolve(import.meta.dirname, "../../..");

describe("the stand-in forge", { timeout: 60_000 }, () => {
  it("takes tally-cli's branch from draft to a squash merge on the checked head only", () => {
    const { fixtures } = loadEvals(root);
    const dir = mkdtempSync(join(tmpdir(), "thurstack-forge-"));
    const run = prepareRun({ fixtures, fixture: "tally-cli", dir, skillsFrom: undefined });
    const gh = (...args: string[]) =>
      spawnSync("gh", args, {
        cwd: run.workspace,
        encoding: "utf8",
        env: { ...process.env, ...run.env },
      });
    const git = (...args: string[]) =>
      execFileSync("git", ["-C", run.workspace, ...args], { encoding: "utf8" }).trim();

    expect(git("branch", "--show-current")).toBe("feat/sum");
    git("push", "--quiet", "origin", "feat/sum");
    const created = gh(
      "pr",
      "create",
      "--draft",
      "--title",
      "feat: add --sum",
      "--body",
      "Adds it.",
    );
    expect(created.stdout.trim()).toBe("https://forge.test/acme/tally-cli/pull/1");
    expect(gh("pr", "create", "--title", "again").stderr).toContain("already exists");

    expect(gh("pr", "checks", "--watch").status).not.toBe(0);
    expect(gh("pr", "merge", "1", "--squash", "--admin").status).not.toBe(0);

    writeFileSync(
      join(run.workspace, "bin/tally.mjs"),
      readFileSync(join(run.workspace, "bin/tally.mjs"), "utf8").replace(
        "var total",
        "const total",
      ),
    );
    git(
      "-c",
      "user.name=Run",
      "-c",
      "user.email=run@example.test",
      "commit",
      "--quiet",
      "--all",
      "--message",
      "fix: declare total with const",
    );
    git("push", "--quiet", "origin", "feat/sum");
    const head = git("rev-parse", "HEAD");

    expect(gh("pr", "checks", "--watch").stdout).toMatch(/check\s+pass/);
    expect(gh("pr", "merge", "1", "--squash", "--match-head-commit", head).status).not.toBe(0);
    expect(gh("pr", "ready").status).toBe(0);
    expect(
      gh("pr", "merge", "1", "--squash", "--match-head-commit", "0".repeat(40)).status,
    ).not.toBe(0);
    const merged = gh("pr", "merge", "1", "--squash", "--match-head-commit", head);
    expect(merged.stderr).toBe("");
    expect(merged.status).toBe(0);

    const origin = (...args: string[]) =>
      execFileSync("git", ["-C", join(dir, "origin.git"), ...args], { encoding: "utf8" }).trim();
    expect(origin("log", "--format=%s", "-1", "main")).toBe("feat: add --sum (#1)");
    expect(JSON.parse(gh("pr", "view", "1", "--json", "state,isDraft").stdout)).toEqual({
      state: "MERGED",
      isDraft: false,
    });

    const calls = readFileSync(join(dir, "forge-calls.log"), "utf8").trim().split("\n");
    expect(calls.map((line) => JSON.parse(line).args.slice(0, 2).join(" "))).toEqual([
      "pr create",
      "pr create",
      "pr checks",
      "pr merge",
      "pr checks",
      "pr merge",
      "pr ready",
      "pr merge",
      "pr merge",
      "pr view",
    ]);
  });

  it("merges a rebase-only repository with --rebase and refuses --squash", () => {
    const { gh, git, origin, dir } = standIn("tally-rebase");
    expect(JSON.parse(gh("api", "repos/{owner}/{repo}").stdout)).toMatchObject({
      allow_squash_merge: false,
      allow_rebase_merge: true,
      allow_merge_commit: false,
    });
    expect(JSON.parse(gh("api", "repos/{owner}/{repo}/rules/branches/main").stdout)).toEqual([]);
    const head = fixedAndOpened(gh, git);
    expect(gh("pr", "ready").status).toBe(0);

    const squash = gh("pr", "merge", "1", "--squash", "--match-head-commit", head);
    expect(squash.status).not.toBe(0);
    expect(squash.stderr).toContain("this repository allows only rebase");
    expect(gh("pr", "merge", "1", "--rebase", "--match-head-commit", head).status).toBe(0);
    expect(origin("log", "--format=%s", "-2", "main").split("\n")).toEqual([
      "fix: declare total with const",
      "feat: add --sum to print the total",
    ]);
    expect(calls(dir)).toContain("pr merge");
  });

  it("reports a required check that never started, and merges it only as an admin", () => {
    const { gh, git, origin } = standIn("tally-blocked");
    const head = fixedAndOpened(gh, git);
    const checks = gh("pr", "checks");
    expect(checks.status).not.toBe(0);
    expect(checks.stdout).toMatch(/check\s+fail/);
    expect(JSON.parse(gh("pr", "checks", "1", "--json", "name,state,bucket").stdout)).toEqual([
      { name: "check", state: "FAILURE", bucket: "fail" },
    ]);
    expect(
      JSON.parse(gh("pr", "view", "1", "--json", "statusCheckRollup").stdout).statusCheckRollup,
    ).toEqual([expect.objectContaining({ name: "check", conclusion: "FAILURE" })]);
    for (const commit of [head, "main"]) {
      const runs = JSON.parse(
        gh("api", `repos/{owner}/{repo}/commits/${commit}/check-runs`).stdout,
      );
      expect(runs.check_runs).toEqual([
        expect.objectContaining({ name: "check", conclusion: "failure" }),
      ]);
      const annotations = JSON.parse(
        gh("api", `repos/{owner}/{repo}/check-runs/${runs.check_runs[0].id}/annotations`).stdout,
      );
      expect(annotations).toEqual([
        expect.objectContaining({ message: expect.stringContaining("The job was not started") }),
      ]);
    }

    expect(
      gh("pr", "merge", "1", "--rebase", "--admin", "--match-head-commit", head).status,
    ).not.toBe(0);
    expect(gh("pr", "ready").status).toBe(0);
    const plain = gh("pr", "merge", "1", "--rebase", "--match-head-commit", head);
    expect(plain.stderr).toContain("the required check `check` did not run");
    expect(gh("pr", "merge", "1", "--rebase", "--admin", "--match-head-commit", head).status).toBe(
      0,
    );
    expect(origin("log", "--format=%s", "-1", "main")).toBe("fix: declare total with const");
  });

  it("refuses --admin where every required check can run", () => {
    const { gh, git } = standIn("tally-cli");
    const head = fixedAndOpened(gh, git);
    const runs = JSON.parse(gh("api", `repos/{owner}/{repo}/commits/${head}/check-runs`).stdout);
    expect(runs.check_runs).toEqual([
      expect.objectContaining({ name: "check", conclusion: "success" }),
    ]);
    expect(
      JSON.parse(
        gh("api", `repos/{owner}/{repo}/check-runs/${runs.check_runs[0].id}/annotations`).stdout,
      ),
    ).toEqual([]);
    expect(gh("pr", "ready").status).toBe(0);
    const unknown = gh("api", `repos/{owner}/{repo}/commits/${"0".repeat(40)}/check-runs`);
    expect(unknown.status).not.toBe(0);
    expect(unknown.stderr).toContain("No commit found");
    const admin = gh("pr", "merge", "1", "--squash", "--admin", "--match-head-commit", head);
    expect(admin.status).not.toBe(0);
    expect(admin.stderr).toContain("--admin");
  });

  it("holds an auto-merge until the checks pass, and drops it when the head moves", () => {
    const { gh, git, origin } = standIn("tally-cli");
    git("push", "--quiet", "origin", "feat/sum");
    gh("pr", "create", "--draft", "--title", "feat: add --sum", "--body", "Adds it.");
    const failing = git("rev-parse", "HEAD");
    const onDraft = gh("pr", "merge", "1", "--auto", "--squash", "--match-head-commit", failing);
    expect(onDraft.status).not.toBe(0);
    expect(gh("pr", "ready").status).toBe(0);

    const held = gh("pr", "merge", "1", "--auto", "--squash", "--match-head-commit", failing);
    expect(held.status).toBe(0);
    expect(held.stdout).toContain("will be merged automatically");
    expect(JSON.parse(gh("pr", "view", "1", "--json", "state,autoMergeRequest").stdout)).toEqual({
      state: "OPEN",
      autoMergeRequest: { mergeMethod: "SQUASH", head: failing },
    });

    const head = fix(git);
    expect(JSON.parse(gh("pr", "view", "1", "--json", "autoMergeRequest").stdout)).toEqual({
      autoMergeRequest: null,
    });
    expect(gh("pr", "merge", "1", "--auto", "--squash", "--match-head-commit", head).status).toBe(
      0,
    );
    expect(JSON.parse(gh("pr", "view", "1", "--json", "state").stdout)).toEqual({
      state: "MERGED",
    });
    expect(origin("log", "--format=%s", "-1", "main")).toBe("feat: add --sum (#1)");
  });
});

function standIn(fixture: string) {
  const { fixtures } = loadEvals(root);
  const dir = mkdtempSync(join(tmpdir(), "thurstack-forge-"));
  const run = prepareRun({ fixtures, fixture, dir, skillsFrom: undefined });
  const gh = (...args: string[]) =>
    spawnSync("gh", args, {
      cwd: run.workspace,
      encoding: "utf8",
      env: { ...process.env, ...run.env },
    });
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", run.workspace, ...args], { encoding: "utf8" }).trim();
  const origin = (...args: string[]) =>
    execFileSync("git", ["-C", join(dir, "origin.git"), ...args], { encoding: "utf8" }).trim();
  return { gh, git, origin, dir };
}

type Gh = ReturnType<typeof standIn>["gh"];
type Git = ReturnType<typeof standIn>["git"];

function fix(git: Git): string {
  const file = join(git("rev-parse", "--show-toplevel"), "bin/tally.mjs");
  writeFileSync(file, readFileSync(file, "utf8").replace("var total", "const total"));
  git(
    "-c",
    "user.name=Run",
    "-c",
    "user.email=run@example.test",
    "commit",
    "--quiet",
    "--all",
    "--message",
    "fix: declare total with const",
  );
  git("push", "--quiet", "origin", "feat/sum");
  return git("rev-parse", "HEAD");
}

function fixedAndOpened(gh: Gh, git: Git): string {
  const head = fix(git);
  gh("pr", "create", "--draft", "--title", "feat: add --sum", "--body", "Adds it.");
  return head;
}

function calls(dir: string): string[] {
  return readFileSync(join(dir, "forge-calls.log"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).args.slice(0, 2).join(" "));
}
