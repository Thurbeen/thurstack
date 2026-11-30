import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { frontmatter } from "../src/frontmatter.ts";

const root = resolve(import.meta.dirname, "../..");
const playbookDirs = [
  "skills/thurstack/playbooks",
  "skills/figure-it-out/references/playbooks",
].map((dir) => join(root, dir));

const block = (text: string) => /^---\n([\s\S]*?)\n---/.exec(text)![1]!;

describe("the playbook frontmatter reader", () => {
  for (const dir of playbookDirs) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
      it(`reads ${file} as the YAML parser does`, () => {
        const text = readFileSync(join(dir, file), "utf8");
        expect(frontmatter(text)).toEqual(parse(block(text)));
      });
    }
  }

  it("reads flow collections, quoted scalars, plain types and folded lines", () => {
    const text = [
      "---",
      "a: {x: 'it''s', y: [1, true, null]}",
      'b: "say \\"hi\\""',
      "c:",
      "- one",
      "- two words",
      "  folded here",
      "d: 2.5 # a note",
      "e:",
      "  - k: v",
      "    nested:",
      "      deep: off",
      "---",
      "body",
    ].join("\n");
    expect(frontmatter(text)).toEqual({
      a: { x: "it's", y: [1, true, null] },
      b: 'say "hi"',
      c: ["one", "two words folded here"],
      d: 2.5,
      e: [{ k: "v", nested: { deep: "off" } }],
    });
  });

  it("refuses what it does not read rather than guess", () => {
    expect(() => frontmatter("no frontmatter")).toThrow(/frontmatter/);
    expect(() => frontmatter("---\ndescription: >-\n  folded\n---\n")).toThrow(/block scalar/);
    expect(() => frontmatter("---\na: [1, 2\n---\n")).toThrow(/unclosed/);
  });
});
