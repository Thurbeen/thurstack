type Line = { indent: number; text: string };
type Value = unknown;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const ENTRY = /^([^\s'"{[\]#][^:#]*?|"[^"]*"|'[^']*'):(?:\s+(.*))?$/;

export function frontmatter(markdown: string): Value {
  const block = FRONTMATTER.exec(markdown);
  if (!block) throw new Error("no frontmatter between --- lines");
  const lines = block[1]!
    .split(/\r?\n/)
    .map((raw) => ({ indent: raw.length - raw.trimStart().length, text: stripComment(raw.trim()) }))
    .filter((line) => line.text !== "");
  if (!lines.length) return null;
  const [value, next] = parseBlock(lines, 0, lines[0]!.indent);
  if (next !== lines.length) throw new Error(`unexpected line: ${lines[next]!.text}`);
  return value;
}

function parseBlock(lines: Line[], at: number, indent: number): [Value, number] {
  return isItem(lines[at]!.text)
    ? parseSequence(lines, at, indent)
    : parseMapping(lines, at, indent);
}

function parseSequence(lines: Line[], at: number, indent: number): [Value[], number] {
  const items: Value[] = [];
  let i = at;
  while (i < lines.length && lines[i]!.indent === indent && isItem(lines[i]!.text)) {
    const rest = lines[i]!.text.slice(1).trimStart();
    if (rest === "") {
      const [value, next] = nested(lines, i + 1, indent);
      items.push(value);
      i = next;
    } else if (ENTRY.test(rest)) {
      const inner = indent + (lines[i]!.text.length - rest.length);
      const shifted = [...lines.slice(0, i), { indent: inner, text: rest }, ...lines.slice(i + 1)];
      const [value, next] = parseMapping(shifted, i, inner);
      items.push(value);
      i = next;
    } else {
      const [text, next] = continued(lines, i + 1, indent, rest);
      items.push(scalar(text));
      i = next;
    }
  }
  return [items, i];
}

function parseMapping(lines: Line[], at: number, indent: number): [Record<string, Value>, number] {
  const map: Record<string, Value> = {};
  let i = at;
  while (i < lines.length && lines[i]!.indent === indent && !isItem(lines[i]!.text)) {
    const entry = ENTRY.exec(lines[i]!.text);
    if (!entry) throw new Error(`not a mapping entry: ${lines[i]!.text}`);
    const key = String(scalar(entry[1]!));
    const rest = entry[2]?.trim() ?? "";
    if (rest === "") {
      const sameIndentItems = i + 1 < lines.length && lines[i + 1]!.indent === indent;
      if (sameIndentItems && isItem(lines[i + 1]!.text)) {
        [map[key], i] = parseSequence(lines, i + 1, indent);
      } else {
        [map[key], i] = nested(lines, i + 1, indent);
      }
    } else {
      if (/^[>|]/.test(rest)) throw new Error(`block scalar not read: ${key}`);
      const [text, next] = continued(lines, i + 1, indent, rest);
      map[key] = scalar(text);
      i = next;
    }
  }
  return [map, i];
}

function nested(lines: Line[], at: number, parent: number): [Value, number] {
  if (at >= lines.length || lines[at]!.indent <= parent) return [null, at];
  return parseBlock(lines, at, lines[at]!.indent);
}

function continued(lines: Line[], at: number, parent: number, first: string): [string, number] {
  const parts = [first];
  let i = at;
  while (i < lines.length && lines[i]!.indent > parent) parts.push(lines[i++]!.text);
  return [parts.join(" "), i];
}

function scalar(text: string): Value {
  if (text.startsWith("{") || text.startsWith("[")) {
    const [value, end] = flow(text, 0);
    if (text.slice(end).trim() !== "") throw new Error(`text after a flow collection: ${text}`);
    return value;
  }
  return plainOrQuoted(text);
}

function flow(text: string, at: number): [Value, number] {
  const open = text[at]!;
  const close = open === "{" ? "}" : "]";
  const items: Value[] = [];
  const map: Record<string, Value> = {};
  let i = at + 1;
  for (;;) {
    i = skipSpaces(text, i);
    if (i >= text.length) throw new Error(`unclosed ${open} in ${text}`);
    if (text[i] === close) return [open === "{" ? map : items, i + 1];
    let value: Value;
    if (text[i] === "{" || text[i] === "[") {
      [value, i] = flow(text, i);
    } else {
      const end = scanFlowScalar(text, i, open === "{");
      const raw = text.slice(i, end).trim();
      i = end;
      if (open === "{" && text[i] === ":") {
        i = skipSpaces(text, i + 1);
        let entry: Value;
        if (text[i] === "{" || text[i] === "[") [entry, i] = flow(text, i);
        else {
          const valueEnd = scanFlowScalar(text, i, false);
          entry = plainOrQuoted(text.slice(i, valueEnd).trim());
          i = valueEnd;
        }
        map[String(plainOrQuoted(raw))] = entry;
        i = afterEntry(text, i, close);
        continue;
      }
      value = plainOrQuoted(raw);
    }
    items.push(value);
    i = afterEntry(text, i, close);
  }
}

function afterEntry(text: string, at: number, close: string): number {
  const i = skipSpaces(text, at);
  if (text[i] === ",") return i + 1;
  if (text[i] === close || i >= text.length) return i;
  throw new Error(`expected , or ${close} in ${text}`);
}

function scanFlowScalar(text: string, at: number, stopAtColon: boolean): number {
  const quote = text[at];
  if (quote === '"' || quote === "'") {
    let i = at + 1;
    while (i < text.length) {
      if (quote === '"' && text[i] === "\\") i += 2;
      else if (text[i] === quote && quote === "'" && text[i + 1] === "'") i += 2;
      else if (text[i] === quote) return i + 1;
      else i++;
    }
    throw new Error(`unclosed quote in ${text}`);
  }
  let i = at;
  while (i < text.length && !",}]".includes(text[i]!)) {
    if (stopAtColon && text[i] === ":" && /\s/.test(text[i + 1] ?? " ")) break;
    i++;
  }
  return i;
}

function plainOrQuoted(text: string): Value {
  if (text.startsWith('"')) return JSON.parse(text);
  if (text.startsWith("'")) return text.slice(1, -1).replaceAll("''", "'");
  if (text === "" || text === "~" || text === "null") return null;
  if (text === "true") return true;
  if (text === "false") return false;
  if (/^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(text)) return Number(text);
  return text;
}

function stripComment(text: string): string {
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s:[{,]/.test(text[i - 1]!))) {
      quote = c;
    } else if (c === "#" && (i === 0 || /\s/.test(text[i - 1]!))) {
      return text.slice(0, i).trimEnd();
    }
  }
  return text;
}

function isItem(text: string): boolean {
  return text === "-" || text.startsWith("- ");
}

function skipSpaces(text: string, at: number): number {
  let i = at;
  while (i < text.length && /\s/.test(text[i]!)) i++;
  return i;
}
