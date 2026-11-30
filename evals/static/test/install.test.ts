import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const skillsCli = join(repositoryRoot, "node_modules/.bin/skills");
const documentedAgents = [
  "claude-code",
  "codex",
  "cursor",
  "gemini-cli",
  "opencode",
  "github-copilot",
];
const perAgentDirectories = [".cursor", ".gemini", ".copilot", ".config/opencode", ".codex"];
const skillNames = readdirSync(join(repositoryRoot, "skills"));

describe("global install with the skills CLI", () => {
  const home = mkdtempSync(join(tmpdir(), "thurstack-home-"));

  beforeAll(() => {
    execFileSync(
      skillsCli,
      ["add", repositoryRoot, "--global", "--yes", "--skill", "*", "--agent", ...documentedAgents],
      {
        cwd: home,
        env: { PATH: process.env.PATH, HOME: home, DISABLE_TELEMETRY: "1", DO_NOT_TRACK: "1" },
        stdio: "pipe",
      },
    );
  }, 120_000);

  it.each(skillNames)("writes one copy of %s to ~/.agents/skills", (name) => {
    const installed = join(home, ".agents/skills", name);
    expect(lstatSync(installed).isDirectory()).toBe(true);
    expect(readFileSync(join(installed, "SKILL.md"), "utf8")).toBe(
      readFileSync(join(repositoryRoot, "skills", name, "SKILL.md"), "utf8"),
    );
  });

  it.each(skillNames)("links ~/.claude/skills/%s to that copy", (name) => {
    const linked = join(home, ".claude/skills", name);
    expect(lstatSync(linked).isSymbolicLink()).toBe(true);
    expect(realpathSync(linked)).toBe(realpathSync(join(home, ".agents/skills", name)));
  });

  it("makes no per-agent copy for the agents that read ~/.agents/skills", () => {
    const created = perAgentDirectories.filter((directory) => existsSync(join(home, directory)));
    expect(created).toEqual([]);
  });
});
