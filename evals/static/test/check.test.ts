import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkRepository } from "../src/check.ts";
import { skillFile, writeRepository } from "./fixture.ts";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const cli = join(repositoryRoot, "evals/static/src/cli.ts");

const brokenRepository = {
  "README.md": "[skills](skills/missing.md)\n",
  "skills/good/SKILL.md": skillFile("name: good\ndescription: Fine."),
  "skills/bad/SKILL.md": skillFile(
    "name: wrong\ndescription: Opens a GitHub pull request.\nversion: 2",
    "See [rule](references/none.md).\n",
  ),
  "skills/empty/notes.md": "",
  "skills/good/references/forge/github.md": "Use GitHub here.\n",
};

describe("checkRepository", () => {
  it("passes on this repository", () => {
    expect(checkRepository(repositoryRoot)).toEqual([]);
  });

  it("reports every rule a broken repository breaks", () => {
    const root = writeRepository(brokenRepository);
    expect(checkRepository(root)).toEqual([
      { file: "README.md", message: "link target skills/missing.md does not exist" },
      { file: "skills/bad/SKILL.md", message: 'name "wrong" must match its directory "bad"' },
      { file: "skills/bad/SKILL.md", message: 'field "version" is not in the Agent Skills spec' },
      { file: "skills/bad/SKILL.md", message: "link target references/none.md does not exist" },
      {
        file: "skills/bad/SKILL.md",
        message: 'line 3: names the forge vendor "GitHub"; name the port instead',
      },
      { file: "skills/empty", message: "skill directory has no SKILL.md" },
    ]);
  });
});

describe("the static check command", () => {
  it("exits 0 on this repository", () => {
    expect(execFileSync("node", [cli, repositoryRoot], { encoding: "utf8" })).toMatch(
      /static checks passed/,
    );
  });

  it("exits 1 and lists the problems on a broken repository", () => {
    const result = spawnSync("node", [cli, writeRepository(brokenRepository)], {
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("skills/empty: skill directory has no SKILL.md");
    expect(result.stderr).toMatch(/6 problems/);
  });
});
