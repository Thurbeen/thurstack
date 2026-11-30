import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const principlesDirectory = "skills/principles/references";
export const principlesSkill = "skills/principles/SKILL.md";
const citationLine = /^Principles:/;
const citedName = /`([^`]+)`/g;

export function loadPrinciples(root: string): Set<string> | undefined {
  const directory = join(root, principlesDirectory);
  if (!existsSync(directory)) return undefined;
  return new Set(
    readdirSync(directory)
      .filter((file) => file.endsWith(".md"))
      .map((file) => file.slice(0, -".md".length)),
  );
}

export function checkCitations(text: string, principles: Set<string>): string[] {
  const lines = text.split("\n");
  return citationLineNumbers(lines).flatMap((index) =>
    [...(lines[index] ?? "").matchAll(citedName)]
      .map((match) => match[1] ?? "")
      .filter((name) => !principles.has(name))
      .map(
        (name) =>
          `line ${index + 1}: cites principle "${name}", which has no file under ${principlesDirectory}/`,
      ),
  );
}

function citationLineNumbers(lines: string[]): number[] {
  const numbers: number[] = [];
  let inParagraph = false;
  lines.forEach((line, index) => {
    if (line.trim() === "") inParagraph = false;
    else if (citationLine.test(line)) inParagraph = true;
    if (inParagraph) numbers.push(index);
  });
  return numbers;
}

export function checkPrinciplesTable(root: string, principles: Set<string>): string[] {
  const table = readFileSync(join(root, principlesSkill), "utf8");
  return [...principles]
    .sort()
    .filter((name) => !table.includes(`](references/${name}.md)`))
    .map((name) => `principle "${name}" has no row in the table`);
}
