import { describe, expect, it } from "vitest";
import { checkRepository } from "../src/check.ts";
import { skillFile, writeRepository } from "./fixture.ts";

const principlesSkill = skillFile(
  "name: principles\ndescription: Rules.",
  "| [test-first](references/test-first.md) | Test first. |\n",
);

function repositoryWith(files: Record<string, string>): string {
  return writeRepository({
    "skills/principles/SKILL.md": principlesSkill,
    "skills/principles/references/test-first.md": "# test-first\n",
    ...files,
  });
}

describe("principle citations", () => {
  it("accepts a Principles line that cites existing principles, over several lines", () => {
    const root = repositoryWith({
      "skills/build/SKILL.md": skillFile(
        "name: build\ndescription: Builds.",
        "Principles: `test-first`,\n`test-first`.\n",
      ),
    });
    expect(checkRepository(root)).toEqual([]);
  });

  it("reports a cited principle with no reference file, on its line", () => {
    const root = repositoryWith({
      "skills/build/SKILL.md": skillFile(
        "name: build\ndescription: Builds.",
        "Principles: `test-first`,\n`idempotant-steps`.\n",
      ),
    });
    expect(checkRepository(root)).toEqual([
      {
        file: "skills/build/SKILL.md",
        message:
          'line 7: cites principle "idempotant-steps", which has no file under skills/principles/references/',
      },
    ]);
  });

  it("reports a principle reference with no row in the principles table", () => {
    const root = repositoryWith({
      "skills/principles/references/least-work.md": "# least-work\n",
    });
    expect(checkRepository(root)).toEqual([
      {
        file: "skills/principles/SKILL.md",
        message: 'principle "least-work" has no row in the table',
      },
    ]);
  });
});
