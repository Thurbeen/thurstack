import { describe, expect, it } from "vitest";
import {
  checkPlainWords,
  loadPlainWords,
  parsePlainWords,
  type PlainWord,
} from "../src/plain-words.ts";

const words: PlainWord[] = [
  { word: "leverage", instead: "use" },
  { word: "in order to", instead: "to" },
];

describe("parsePlainWords", () => {
  it("reads the word and its replacement from each table row", () => {
    const table = [
      "# Words",
      "",
      "| Word | Instead |",
      "| --- | --- |",
      "| leverage | use |",
      "| in order to | to |",
      "",
    ].join("\n");
    expect(parsePlainWords(table)).toEqual(words);
  });
});

describe("checkPlainWords", () => {
  it("reports a listed word with its line and replacement", () => {
    expect(checkPlainWords("docs/x.md", "intro\nWe Leverage caches.", words)).toEqual([
      'line 2: "Leverage" is on the unslop word list (plain-words); write "use"',
    ]);
  });

  it("matches phrases and whole words only", () => {
    expect(checkPlainWords("README.md", "Run it in order to see.", words)).toHaveLength(1);
    expect(checkPlainWords("README.md", "the leverages and releverage", words)).toEqual([]);
  });

  it("ignores code", () => {
    const text = "Call `leverage()`.\n\n```sh\nleverage --all\n```\n";
    expect(checkPlainWords("skills/demo/SKILL.md", text, words)).toEqual([]);
  });

  it("scans skills, docs, the README and the agent guide", () => {
    for (const file of ["skills/demo/SKILL.md", "docs/x.md", "README.md", "AGENTS.md"]) {
      expect(checkPlainWords(file, "leverage", words)).toHaveLength(1);
    }
  });

  it("skips the unslop skill itself and files outside the scanned set", () => {
    for (const file of [
      "skills/unslop/references/words.md",
      "skills/unslop/SKILL.md",
      "evals/fixtures/sloppy.md",
      "evals/static/src/x.ts",
      "skills/demo/run.ts",
    ]) {
      expect(checkPlainWords(file, "leverage", words)).toEqual([]);
    }
  });
});

describe("the shipped word list", () => {
  const shipped = loadPlainWords();

  it.each(["delve", "leverage", "utilize", "seamless", "in order to"])("lists %s", (word) => {
    expect(shipped.map((entry) => entry.word)).toContain(word);
  });

  it("gives every word a replacement", () => {
    expect(shipped.every((entry) => entry.instead.length > 0)).toBe(true);
  });

  it("does not list harness, which thurstack uses as a port name", () => {
    expect(shipped.map((entry) => entry.word)).not.toContain("harness");
  });
});
