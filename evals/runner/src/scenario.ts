import { blockquote, firstLink, sections, tables, type Section, type Table } from "./markdown.ts";

export type OutputType = "string" | "integer" | "number" | "boolean" | "object" | "array";
export type Outputs = Record<string, { type: OutputType; required: boolean }>;

export type Run = {
  id: string;
  brief: string;
  fixture?: string;
  setup?: string;
  outputs: Outputs;
};

export type RubricItem = { item: string; passesWhen: string; evidence: string };

export type Scenario = {
  name: string;
  title: string;
  fixture?: string;
  manual?: string;
  runs: Run[];
  rubric: RubricItem[];
};

const preamblePattern = /opens\s+`(Use the thurstack skill\.[^`]*)`/;
const outputPattern = /`([A-Za-z]\w*): (string|integer|number|boolean|object|array)(!?)`/g;
const noSetup = new Set(["", "none"]);

export function parseScenario(
  name: string,
  text: string,
): { scenario?: Scenario; problems: string[] } {
  const problems: string[] = [];
  const found = new Map(sections(text, 2).map((s) => [s.heading, s]));
  const title = /^# Scenario: (.+)$/m.exec(text)?.[1]?.trim();
  if (!title) problems.push('no "# Scenario: <title>" heading');
  for (const required of ["Fixture", "Expected", "Rubric", "Baseline"]) {
    if (!found.has(required)) problems.push(`no ${required} section`);
  }

  const fixtureSection = found.get("Fixture");
  const fixtureText = fixtureSection?.body.join("\n") ?? "";
  const fixture = fixtureSection ? firstLink(fixtureSection.body) : undefined;
  const manual = manualReason(fixtureText);
  if (fixtureSection && !fixture && !manual) {
    problems.push("the Fixture section links no fixture and has no Manual: line");
  }

  const runs = readRuns(found.get("Brief"), found.get("Runs"), fixtureText, problems);
  const rubric = readRubric(found.get("Rubric"), problems);
  if (problems.length > 0) return { problems };
  return {
    scenario: {
      name,
      title: title!,
      ...(fixture ? { fixture } : {}),
      ...(manual ? { manual } : {}),
      runs,
      rubric,
    },
    problems,
  };
}

function manualReason(text: string): string | undefined {
  const paragraph = text.split(/\n\s*\n/).find((p) => p.trimStart().startsWith("Manual: "));
  return paragraph?.trim().slice("Manual: ".length).replace(/\s+/g, " ");
}

function readRuns(
  brief: Section | undefined,
  runsSection: Section | undefined,
  fixtureText: string,
  problems: string[],
): Run[] {
  if (brief && runsSection) {
    problems.push("has both a Brief and a Runs section");
    return [];
  }
  if (brief) return briefRuns(blockquote(brief.body), fixtureText);
  if (runsSection) return tableRuns(runsSection, problems);
  problems.push("no Brief or Runs section");
  return [];
}

function briefRuns(brief: string, fixtureText: string): Run[] {
  const session: Run = { id: "session", brief, outputs: {} };
  const preamble = preamblePattern.exec(fixtureText.replace(/\s+/g, " "))?.[1];
  if (!preamble) return [session];
  return [
    session,
    { id: "fleet", brief: `${preamble}\n\n${brief}`, outputs: outputs(fixtureText) },
  ];
}

function outputs(text: string): Outputs {
  return Object.fromEntries(
    [...text.matchAll(outputPattern)].map(([, name, type, bang]) => [
      name!,
      { type: type as OutputType, required: bang === "!" },
    ]),
  );
}

function tableRuns(runsSection: Section, problems: string[]): Run[] {
  const table = requireColumns(runsSection, "Runs", ["Run", "Brief"], problems);
  if (!table) return [];
  const column = (name: string) => table.columns.indexOf(name);
  const runs: Run[] = [];
  for (const { cells } of table.rows) {
    const cell = (name: string) => (column(name) >= 0 ? (cells[column(name)] ?? "") : "");
    const id = cell("Run");
    const run: Run = { id, brief: cell("Brief"), outputs: {} };
    const fixture = firstLink([cell("Fixture")]);
    if (fixture) run.fixture = fixture;
    if (!noSetup.has(cell("Setup"))) run.setup = cell("Setup");
    if (runs.some((r) => r.id === id)) problems.push(`run "${id}": id is already used`);
    if (!run.brief) problems.push(`run "${id}": brief is empty`);
    runs.push(run);
  }
  return runs;
}

function readRubric(rubric: Section | undefined, problems: string[]): RubricItem[] {
  if (!rubric) return [];
  const table = requireColumns(rubric, "Rubric", ["Item", "Passes when", "Evidence"], problems);
  if (!table) return [];
  if (table.rows.length === 0) problems.push("the Rubric table has no item");
  return table.rows.map(({ cells: [item = "", passesWhen = "", evidence = ""] }) => ({
    item,
    passesWhen,
    evidence,
  }));
}

function requireColumns(
  where: Section,
  name: string,
  columns: string[],
  problems: string[],
): Table | undefined {
  const table = tables(where.body)[0];
  const has = table?.columns ?? [];
  if (columns.every((column) => has.includes(column))) return table;
  problems.push(
    `the ${name} table needs the columns ${columns.join(", ")}; it has ${has.join(", ")}`,
  );
  return undefined;
}
