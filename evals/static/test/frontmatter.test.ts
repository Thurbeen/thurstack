import { describe, expect, it } from "vitest";
import { checkSkillFile } from "../src/frontmatter.ts";
import { skillFile } from "./fixture.ts";

const valid = "name: demo\ndescription: Does the demo thing. Use when a demo is needed.";

describe("checkSkillFile", () => {
  it("accepts a minimal valid skill", () => {
    expect(checkSkillFile("demo", skillFile(valid))).toEqual([]);
  });

  it("accepts every optional spec field", () => {
    const frontmatter = [
      valid,
      "license: MIT",
      "compatibility: Needs git.",
      "metadata:",
      '  version: "1.0"',
      "allowed-tools: Read Bash(git:*)",
    ].join("\n");
    expect(checkSkillFile("demo", skillFile(frontmatter))).toEqual([]);
  });

  it("rejects a file without frontmatter", () => {
    expect(checkSkillFile("demo", "# Demo\n")).toEqual([
      "SKILL.md must start with a YAML frontmatter block between --- lines",
    ]);
  });

  it("rejects frontmatter that is not a mapping", () => {
    expect(checkSkillFile("demo", skillFile("- a\n- b"))).toEqual([
      "frontmatter must be a YAML mapping",
    ]);
  });

  it("rejects invalid YAML", () => {
    const problems = checkSkillFile("demo", skillFile("name: [demo"));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^frontmatter is not valid YAML/);
  });

  it("requires the name to match its directory", () => {
    expect(checkSkillFile("other", skillFile(valid))).toEqual([
      'name "demo" must match its directory "other"',
    ]);
  });

  it.each(["Demo", "-demo", "demo-", "de--mo", "de_mo", "a".repeat(65)])(
    "rejects the badly formed name %s",
    (name) => {
      const problems = checkSkillFile(name, skillFile(`name: ${name}\ndescription: x`));
      expect(problems).toContain(
        `name "${name}" must be 1-64 lowercase letters, digits and single hyphens, not at either end`,
      );
    },
  );

  it("requires a name and a description", () => {
    expect(checkSkillFile("demo", skillFile("license: MIT"))).toEqual([
      "name is required and must be a string",
      "description is required and must be a string",
    ]);
  });

  it("rejects an empty or too long description", () => {
    expect(checkSkillFile("demo", skillFile('name: demo\ndescription: "  "'))).toEqual([
      "description must be 1-1024 characters",
    ]);
    const long = "x".repeat(1025);
    expect(checkSkillFile("demo", skillFile(`name: demo\ndescription: ${long}`))).toEqual([
      "description must be 1-1024 characters",
    ]);
  });

  it("rejects fields outside the spec", () => {
    expect(checkSkillFile("demo", skillFile(`${valid}\nversion: 1\ntags: [a]`))).toEqual([
      'field "version" is not in the Agent Skills spec',
      'field "tags" is not in the Agent Skills spec',
    ]);
  });

  it("checks the types and limits of optional fields", () => {
    const frontmatter = [
      valid,
      "license: 3",
      `compatibility: ${"y".repeat(501)}`,
      "metadata:",
      "  version: 1",
      "allowed-tools: [Read]",
    ].join("\n");
    expect(checkSkillFile("demo", skillFile(frontmatter))).toEqual([
      "license must be a string",
      "compatibility must be 1-500 characters",
      "metadata must map string keys to string values",
      "allowed-tools must be a space-separated string",
    ]);
  });
});
