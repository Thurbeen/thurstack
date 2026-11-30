import { describe, expect, it } from "vitest";
import { checkLinks } from "../src/links.ts";
import { writeRepository } from "./fixture.ts";

describe("checkLinks", () => {
  const root = writeRepository({
    "README.md": "",
    "docs/guide.md": "",
    "skills/demo/SKILL.md": "",
    "skills/demo/references/rule.md": "",
    "skills/other/SKILL.md": "",
  });

  it("accepts links that resolve, with or without a fragment", () => {
    const text = "[a](references/rule.md) [b](references/rule.md#why) [c](#local)";
    expect(checkLinks(root, "skills/demo/SKILL.md", text)).toEqual([]);
  });

  it("ignores external links and links inside code", () => {
    const text = [
      "[web](https://example.com) [mail](mailto:a@b.c)",
      "`[x](missing.md)`",
      "```",
      "[y](missing.md)",
      "```",
    ].join("\n");
    expect(checkLinks(root, "README.md", text)).toEqual([]);
  });

  it("reports a link whose target does not exist", () => {
    expect(checkLinks(root, "docs/guide.md", "[x](../missing.md)")).toEqual([
      "link target ../missing.md does not exist",
    ]);
  });

  it("checks reference-style link definitions", () => {
    expect(checkLinks(root, "README.md", "[x]: docs/nope.md")).toEqual([
      "link target docs/nope.md does not exist",
    ]);
  });

  it("keeps links inside a skill within that skill's directory", () => {
    expect(checkLinks(root, "skills/demo/SKILL.md", "[x](../other/SKILL.md)")).toEqual([
      "link target ../other/SKILL.md leaves the skill directory skills/demo",
    ]);
  });

  it("lets files outside skills link into a skill", () => {
    expect(checkLinks(root, "README.md", "[x](skills/demo/SKILL.md)")).toEqual([]);
  });
});
