export type Section = { heading: string; line: number; body: string[] };

export type Table = { line: number; columns: string[]; rows: { line: number; cells: string[] }[] };

export type Fence = { info: string; content: string };

const fenceOpener = /^(`{3,}|~{3,})(.*)$/;

export function sections(text: string, level: number): Section[] {
  const marker = `${"#".repeat(level)} `;
  const found: Section[] = [];
  let fence: string | undefined;
  text.split("\n").forEach((line, index) => {
    fence = nextFence(fence, line);
    if (fence === undefined && line.startsWith(marker)) {
      found.push({ heading: line.slice(marker.length).trim(), line: index + 1, body: [] });
    } else {
      found.at(-1)?.body.push(line);
    }
  });
  return found;
}

export function section(text: string, level: number, heading: string): Section | undefined {
  return sections(text, level).find((s) => s.heading === heading);
}

export function tables(lines: string[], firstLine = 1): Table[] {
  const found: Table[] = [];
  let current: Table | undefined;
  lines.forEach((line, index) => {
    if (!line.trimStart().startsWith("|")) {
      current = undefined;
      return;
    }
    const cells = splitRow(line);
    if (!current) {
      current = { line: firstLine + index, columns: cells, rows: [] };
      found.push(current);
    } else if (!cells.every((cell) => /^:?-+:?$/.test(cell))) {
      current.rows.push({ line: firstLine + index, cells });
    }
  });
  return found;
}

export function fences(lines: string[]): Fence[] {
  const found: Fence[] = [];
  let open: { marker: string; info: string; content: string[] } | undefined;
  for (const line of lines) {
    if (open) {
      if (closes(open.marker, line)) {
        found.push({ info: open.info, content: open.content.map((l) => `${l}\n`).join("") });
        open = undefined;
      } else {
        open.content.push(line);
      }
      continue;
    }
    const opener = fenceOpener.exec(line);
    if (opener) open = { marker: opener[1]!, info: opener[2]!.trim(), content: [] };
  }
  return found;
}

export function blockquote(lines: string[]): string {
  return lines
    .filter((line) => line.startsWith(">"))
    .map((line) => line.replace(/^> ?/, ""))
    .join("\n")
    .replace(/(\S)\n(?=\S)/g, "$1 ")
    .trim();
}

const markdownLink = /\]\((?:[^)]*\/)?([a-z0-9-]+)\.md\)/;

export function firstLink(lines: string[]): string | undefined {
  return lines.map((line) => markdownLink.exec(line)?.[1]).find((name) => name !== undefined);
}

function splitRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function nextFence(fence: string | undefined, line: string): string | undefined {
  if (fence !== undefined) return closes(fence, line) ? undefined : fence;
  return fenceOpener.exec(line)?.[1];
}

function closes(marker: string, line: string): boolean {
  const trimmed = line.trimEnd();
  return trimmed.length >= marker.length && trimmed === marker[0]!.repeat(trimmed.length);
}
