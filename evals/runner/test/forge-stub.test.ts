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
});
