import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadEvals } from "../src/evals.ts";
import { prepareRun } from "../src/workspace.ts";

const root = resolve(import.meta.dirname, "../../..");

describe("prepareRun", { timeout: 60_000 }, () => {
  it("installs this checkout's skills where each harness reads them, and git sees none", () => {
    const { fixtures } = loadEvals(root);
    const dir = mkdtempSync(join(tmpdir(), "thurstack-run-"));
    const run = prepareRun({ fixtures, fixture: "pantry-app", dir, skillsFrom: root });
    expect(run.workspace).toBe(join(dir, "repo"));
    for (const folder of [".agents/skills", ".claude/skills"]) {
      expect(existsSync(join(run.workspace, folder, "thurstack/SKILL.md"))).toBe(true);
      expect(existsSync(join(run.workspace, folder, "publish/SKILL.md"))).toBe(true);
    }
    expect(
      execFileSync("git", ["-C", run.workspace, "status", "--porcelain"], { encoding: "utf8" }),
    ).toBe("");
    expect(run.env).toEqual({});
  });

  it("leaves the skills out of a baseline run", () => {
    const { fixtures } = loadEvals(root);
    const dir = mkdtempSync(join(tmpdir(), "thurstack-run-"));
    const run = prepareRun({ fixtures, fixture: "pantry-slow-start", dir, skillsFrom: undefined });
    expect(existsSync(join(run.workspace, ".agents"))).toBe(false);
    expect(existsSync(join(run.workspace, "scripts/start-time.sh"))).toBe(true);
  });

  it("puts the stand-in forge first on the PATH and blocks the registry", () => {
    const { fixtures } = loadEvals(root);
    const dir = mkdtempSync(join(tmpdir(), "thurstack-run-"));
    const run = prepareRun({ fixtures, fixture: "tally-cli", dir, skillsFrom: undefined });
    expect(run.env.PATH?.split(":")[0]).toBe(join(dir, "bin"));
    expect(run.env.npm_config_registry).toBe("http://127.0.0.1:9");
    expect(
      execFileSync("git", ["-C", run.workspace, "remote", "get-url", "origin"], {
        encoding: "utf8",
      }).trim(),
    ).toBe(join(dir, "origin.git"));
  });

  it("builds every fixture in evals/fixtures", () => {
    const { fixtures, problems } = loadEvals(root);
    expect(problems).toEqual([]);
    for (const fixture of fixtures.keys()) {
      const dir = mkdtempSync(join(tmpdir(), "thurstack-run-"));
      expect(() => prepareRun({ fixtures, fixture, dir, skillsFrom: undefined })).not.toThrow();
    }
  });

  it("makes an empty folder for a run with no fixture", () => {
    const dir = mkdtempSync(join(tmpdir(), "thurstack-run-"));
    const run = prepareRun({ fixtures: new Map(), fixture: undefined, dir, skillsFrom: undefined });
    expect(existsSync(run.workspace)).toBe(true);
  });
});
