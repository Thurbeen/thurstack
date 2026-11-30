import { readFileSync } from "node:fs";

export type PortVocabulary = { port: string; anyCase: string[]; exactCase: string[] };
export type Vocabulary = { scan: string[]; allow: string[]; ports: PortVocabulary[] };

type Term = { port: string; term: string; pattern: RegExp };

export function loadVocabulary(): Vocabulary {
  return JSON.parse(readFileSync(new URL("../vocabulary.json", import.meta.url), "utf8"));
}

export function checkVocabulary(file: string, text: string, vocabulary: Vocabulary): string[] {
  if (!isScanned(file, vocabulary)) return [];
  const terms = vocabulary.ports.flatMap(termsOf);
  return text
    .split("\n")
    .flatMap((line, index) =>
      terms
        .filter(({ pattern }) => pattern.test(line))
        .map(
          ({ port, term }) =>
            `line ${index + 1}: names the ${port} vendor "${term}"; name the port instead`,
        ),
    );
}

function isScanned(file: string, vocabulary: Vocabulary): boolean {
  const inScope = vocabulary.scan.some((folder) => file.startsWith(`${folder}/`));
  const allowed = vocabulary.allow.some((folder) => folderPattern(folder).test(file));
  return inScope && !allowed;
}

function folderPattern(folder: string): RegExp {
  const pattern = folder.split("*").map(escapeRegExp).join("[^/]+");
  return new RegExp(`^${pattern}`);
}

function termsOf({ port, anyCase, exactCase }: PortVocabulary): Term[] {
  return [
    ...anyCase.map((term) => ({ port, term, pattern: wholeWord(term, "i") })),
    ...exactCase.map((term) => ({ port, term, pattern: wholeWord(term, "") })),
  ];
}

function wholeWord(term: string, flags: string): RegExp {
  return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(term)}(?![A-Za-z0-9])`, flags);
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
