import { readFileSync } from "node:fs";
import { withoutCode } from "./markdown.ts";
import { escapeRegExp } from "./vocabulary.ts";

export type PlainWord = { word: string; instead: string };

const scannedFiles = /^(skills\/(?!unslop\/)[^/]+\/.*\.md|docs\/.*\.md|README\.md|AGENTS\.md)$/;
const tableRow = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/;
const headerOrRule = /^(Word|-+)$/;

export function loadPlainWords(): PlainWord[] {
  const wordList = new URL("../../../skills/unslop/references/words.md", import.meta.url);
  return parsePlainWords(readFileSync(wordList, "utf8"));
}

export function parsePlainWords(text: string): PlainWord[] {
  return text.split("\n").flatMap((line) => {
    const [, word, instead] = tableRow.exec(line) ?? [];
    if (!word || !instead || headerOrRule.test(word)) return [];
    return [{ word, instead }];
  });
}

export function checkPlainWords(file: string, text: string, words: PlainWord[]): string[] {
  if (!scannedFiles.test(file)) return [];
  const patterns = words.map((entry) => ({ ...entry, pattern: wholePhrase(entry.word) }));
  return withoutCode(text)
    .split("\n")
    .flatMap((line, index) =>
      patterns.flatMap(({ instead, pattern }) => {
        const found = pattern.exec(line)?.[0];
        return found
          ? [
              `line ${index + 1}: "${found}" is on the unslop word list (plain-words); write "${instead}"`,
            ]
          : [];
      }),
    );
}

function wholePhrase(phrase: string): RegExp {
  const escaped = escapeRegExp(phrase).replace(/ /g, "\\s+");
  return new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-])`, "i");
}
