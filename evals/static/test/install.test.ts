import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const skillsCli = join(repositoryRoot, "node_modules/.bin/skills");
const documentedAgents = ["universal", "claude-code"];
const perAgentDirectories = [".cursor", ".gemini", ".copilot", ".config/opencode", ".codex"];
const skillNames = readdirSync(join(repositoryRoot, "skills"));
const documentedInstall = [
  `npx skills add Thurbeen/thurstack --global --skill '*'`,
  `  --agent ${documentedAgents.join(" ")} --yes`,
].join(" \\\n");
const userFacingDocs = [
  "README.md",
  ...markdownUnder("docs"),
  ...markdownUnder("evals"),
  ...skillNames.map((name) => `skills/${name}/SKILL.md`),
];
const pipedInstaller = /\b(curl|wget|irm|iwr)\b[^\n|]*\|\s*(sh|bash|iex)\b/;
const pinnedTool = /\b(skills|thurview|fleet|node|gh|glab|jq)@v?\d|\b(npx|npm)\b[^\n]*@\d+\.\d+/;
const externalSkill = /thurview-pr-review|Thurbeen\/publish|skills add Thurbeen\/thurview/i;

function markdownUnder(folder: string): string[] {
  return readdirSync(join(repositoryRoot, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".md"))
    .map((file) => `${folder}/${file}`);
}

function read(file: string): string {
  return readFileSync(join(repositoryRoot, file), "utf8");
}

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

  it.each(["setup.sh", "setup.ps1", "vega-task.jq"])(
    "ships %s inside the installed setup skill",
    (script) => {
      expect(read(`skills/setup/scripts/${script}`)).toBe(
        readFileSync(join(home, ".agents/skills/setup/scripts", script), "utf8"),
      );
    },
  );

  it("keeps setup.sh executable in the installed setup skill", () => {
    const mode = statSync(join(home, ".agents/skills/setup/scripts/setup.sh")).mode;
    expect(mode & 0o111).toBe(0o111);
  });

  it("changes nothing when the install runs again", () => {
    const layout = () =>
      skillNames.map((name) => [
        name,
        realpathSync(join(home, ".claude/skills", name)),
        readdirSync(join(home, ".agents/skills", name)).sort(),
      ]);
    const before = layout();
    execFileSync(
      skillsCli,
      ["add", repositoryRoot, "--global", "--yes", "--skill", "*", "--agent", ...documentedAgents],
      {
        cwd: home,
        env: { PATH: process.env.PATH, HOME: home, DISABLE_TELEMETRY: "1", DO_NOT_TRACK: "1" },
        stdio: "pipe",
      },
    );
    expect(layout()).toEqual(before);
    expect(readdirSync(join(home, ".agents/skills")).sort()).toEqual([...skillNames].sort());
  }, 120_000);

  it("makes no per-agent copy for the agents that read ~/.agents/skills", () => {
    const created = perAgentDirectories.filter((directory) => existsSync(join(home, directory)));
    expect(created).toEqual([]);
  });
});

describe("the documented entry point", () => {
  it("starts the README with the global skills CLI install", () => {
    const firstBlock = /```sh\n([\s\S]*?)\n```/.exec(read("README.md"))?.[1];
    expect(firstBlock).toBe(documentedInstall);
  });

  it("documents the same command in the install guide", () => {
    expect(read("docs/install.md")).toContain(documentedInstall);
  });

  it.each(userFacingDocs)("%s pipes no download into a shell", (file) => {
    expect(read(file)).not.toMatch(pipedInstaller);
  });

  it.each(userFacingDocs.filter((file) => !file.includes("/references/engines/")))(
    "%s pins no tool version, so it never goes stale",
    (file) => {
      expect(read(file)).not.toMatch(pinnedTool);
    },
  );

  it.each(userFacingDocs)("%s depends on no external skill repository", (file) => {
    expect(read(file)).not.toMatch(externalSkill);
  });
});
