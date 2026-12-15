const scannedFiles = /^(skills\/.*\.md|docs\/.*\.md|evals\/.*\.md|README\.md)$/;
const outcomes = ["shipped", "stuck", "failed", "not-applicable"];
const placeholder = /^<[^>]+>$/;
const resultCommand = /fleet result\b/;
const outcomeFlag = /--outcome[=\s]+([^\s`'"\\]+)/;
const questionId = /"kind"\s*:\s*"Question"\s*,\s*"id"\s*:\s*"([^"]*)"/g;
const gateQuestionId = /^gate-[^"]+-g[^"]+$/;
const declaredJson = /fleet declare\b.*?--json\s+'([^']*)'/g;
const artifactTypes = ["plan", "design", "doc", "report"];

type Declaration = Record<string, unknown>;

export function checkFleetCommands(file: string, text: string): string[] {
  if (!scannedFiles.test(file)) return [];
  const lines = text.split("\n");
  return lines.flatMap((line, index) => [
    ...checkResult(withContinuations(lines, index), index + 1),
    ...checkQuestionIds(line, index + 1),
    ...declarations(line).flatMap((declaration) => [
      ...checkArtifact(declaration, index + 1),
      ...checkThreadReply(declaration, index + 1),
    ]),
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

function declarations(line: string): Declaration[] {
  return [...line.matchAll(declaredJson)].flatMap((match) => parseDeclaration(match[1] ?? ""));
}

function parseDeclaration(json: string): Declaration[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === "object" && parsed !== null ? [parsed as Declaration] : [];
  } catch {
    return [];
  }
}

function checkArtifact(declaration: Declaration, lineNumber: number): string[] {
  if (declaration.kind !== "Artifact") return [];
  const { title, revision, type } = declaration;
  const problems: string[] = [];
  if (typeof title !== "string" || title === "") {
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
  return problems;
}

function checkThreadReply(declaration: Declaration, lineNumber: number): string[] {
  if (declaration.kind !== "Comment" || !("resolves" in declaration)) return [];
  return typeof declaration.thread === "string"
    ? []
    : [`line ${lineNumber}: Comment declaration resolves a thread it does not name; add thread`];
}
