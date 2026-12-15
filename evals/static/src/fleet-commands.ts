const scannedFiles = /^(skills\/.*\.md|docs\/.*\.md|evals\/.*\.md|README\.md)$/;
const outcomes = ["shipped", "stuck", "failed", "not-applicable"];
const placeholder = /^<[^>]+>$/;
const resultCommand = /fleet result\b/;
const outcomeFlag = /--outcome[=\s]+([^\s`'"\\]+)/;
const questionId = /"kind"\s*:\s*"Question"\s*,\s*"id"\s*:\s*"([^"]*)"/g;
const gateQuestionId = /^gate-[^"]+-g[^"]+$/;
const declaredJson = /fleet declare\b.*?--json\s+'/g;
const anyPlaceholder = /<[^>]+>/;
const invalidJson = "fleet declare --json is not valid JSON";
const artifactTypes = ["plan", "design", "doc", "report"];

type Declaration = Record<string, unknown>;
type Parsed = { declaration: Declaration } | { problem: string } | undefined;

export function checkFleetCommands(file: string, text: string): string[] {
  if (!scannedFiles.test(file)) return [];
  const lines = text.split("\n");
  return lines.flatMap((line, index) => [
    ...checkResult(withContinuations(lines, index), index + 1),
    ...checkQuestionIds(line, index + 1),
    ...checkDeclarations(withContinuations(lines, index), index + 1),
  ]);
}

function withContinuations(lines: string[], start: number): string {
  let command = lines[start] ?? "";
  for (let next = start + 1; command.trimEnd().endsWith("\\") && next < lines.length; next++) {
    command = `${command.trimEnd().slice(0, -1)} ${lines[next]}`;
  }
  return command;
}

function checkResult(command: string, lineNumber: number): string[] {
  if (!resultCommand.test(command)) return [];
  const outcome = outcomeFlag.exec(command)?.[1];
  if (outcome === undefined) return [];
  const problems: string[] = [];
  if (!outcomes.includes(outcome) && !placeholder.test(outcome)) {
    problems.push(
      `line ${lineNumber}: fleet result outcome "${outcome}" is not one of ${outcomes.join(", ")}`,
    );
  }
  if (!command.includes("--generation")) {
    problems.push(
      `line ${lineNumber}: fleet result names no --generation; a result must name the brief's generation`,
    );
  }
  return problems;
}

function checkQuestionIds(line: string, lineNumber: number): string[] {
  return [...line.matchAll(questionId)]
    .map((match) => match[1] ?? "")
    .filter((id) => !gateQuestionId.test(id))
    .map((id) => `line ${lineNumber}: Question id "${id}" must be gate-<gate id>-g<generation>`);
}

function checkDeclarations(command: string, lineNumber: number): string[] {
  return [...command.matchAll(declaredJson)].flatMap((match) => {
    const parsed = parseDeclaration(jsonObjectAt(command, match.index + match[0].length));
    if (parsed === undefined) return [];
    if ("problem" in parsed) return [`line ${lineNumber}: ${parsed.problem}`];
    return [
      ...checkArtifact(parsed.declaration, lineNumber),
      ...checkThreadReply(parsed.declaration, lineNumber),
    ];
  });
}

function jsonObjectAt(command: string, start: number): string {
  let depth = 0;
  let inString = false;
  for (let at = start; at < command.length; at++) {
    const character = command[at];
    if (inString) {
      if (character === "\\") at++;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if (character === "{") depth++;
    else if (character === "}" && --depth === 0) return command.slice(start, at + 1);
  }
  return command.slice(start);
}

function parseDeclaration(json: string): Parsed {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed === "object" && parsed !== null)
      return { declaration: parsed as Declaration };
  } catch {
    if (anyPlaceholder.test(json)) return undefined;
  }
  return { problem: invalidJson };
}

function checkArtifact(declaration: Declaration, lineNumber: number): string[] {
  if (declaration.kind !== "Artifact") return [];
  const { id, title, revision, type, renders } = declaration;
  const problems: string[] = [];
  if (typeof id !== "string" || id === "") {
    problems.push(`line ${lineNumber}: Artifact declaration has no id`);
  } else if (/[^A-Za-z0-9._-]/.test(id)) {
    problems.push(
      `line ${lineNumber}: Artifact id "${id}" holds a character other than letters, digits, ".", "_" and "-"`,
    );
  }
  if (typeof title !== "string" || title.trim() === "") {
    problems.push(`line ${lineNumber}: Artifact declaration has no title`);
  }
  if (!Number.isInteger(revision) || (revision as number) < 1) {
    problems.push(
      `line ${lineNumber}: Artifact declaration has no revision; a revision is an integer from 1`,
    );
  }
  if (type !== undefined && !artifactTypes.includes(String(type))) {
    problems.push(
      `line ${lineNumber}: Artifact type "${String(type)}" is not one of ${artifactTypes.join(", ")}`,
    );
  }
  if (renders !== undefined && !areRenders(renders)) {
    problems.push(
      `line ${lineNumber}: Artifact renders is not a list of objects that each have a url`,
    );
  }
  return problems;
}

function areRenders(renders: unknown): boolean {
  return (
    Array.isArray(renders) &&
    renders.every(
      (render) =>
        typeof render === "object" &&
        render !== null &&
        typeof (render as Declaration).url === "string" &&
        (render as Declaration).url !== "",
    )
  );
}

function checkThreadReply(declaration: Declaration, lineNumber: number): string[] {
  if (declaration.kind !== "Comment" || !("resolves" in declaration)) return [];
  return typeof declaration.thread === "string"
    ? []
    : [`line ${lineNumber}: Comment declaration resolves a thread it does not name; add thread`];
}
