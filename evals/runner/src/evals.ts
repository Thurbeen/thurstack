import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parse } from "yaml";
import { parseFixture, type Fixture } from "./fixture.ts";
import { formatPick, parseRouting, type Pick, type RoutingCase } from "./routing.ts";
import { parseScenario, type Scenario } from "./scenario.ts";

export type Problem = { file: string; message: string };

export type Evals = {
  cases: RoutingCase[];
  scenarios: Scenario[];
  fixtures: Map<string, Fixture>;
  problems: Problem[];
};

const routingFile = "evals/routing.md";
const scenariosFolder = "evals/scenarios";
const fixturesFolder = "evals/fixtures";
const frontmatterBlock = /^---\r?\n([\s\S]*?)\r?\n---/;

export function loadEvals(root: string): Evals {
  const problems: Problem[] = [];
  const report = (file: string) => (message: string) => problems.push({ file, message });

  const fixtures = new Map<string, Fixture>();
  for (const file of markdownFiles(root, fixturesFolder)) {
    const { fixture, problems: found } = parseFixture(name(file), read(root, file));
    found.forEach(report(file));
    if (fixture) fixtures.set(fixture.name, fixture);
  }
  for (const fixture of fixtures.values()) {
    if (fixture.base && !fixtures.has(fixture.base)) {
      report(`${fixturesFolder}/${fixture.name}.md`)(`base "${fixture.base}" is not a fixture`);
    }
  }
  const fixtureNames = new Set(markdownFiles(root, fixturesFolder).map(name));

  const scenarios: Scenario[] = [];
  for (const file of markdownFiles(root, scenariosFolder)) {
    const { scenario, problems: found } = parseScenario(name(file), read(root, file));
    found.forEach(report(file));
    if (!scenario) continue;
    const linked = [scenario.fixture, ...scenario.runs.map((run) => run.fixture)];
    for (const fixture of new Set(linked)) {
      if (fixture && !fixtureNames.has(fixture)) {
        report(file)(`fixture "${fixture}" is not in ${fixturesFolder}/`);
      }
    }
    scenarios.push(scenario);
  }

  const cases: RoutingCase[] = [];
  if (existsSync(join(root, routingFile))) {
    const parsed = parseRouting(read(root, routingFile));
    parsed.problems.forEach(report(routingFile));
    const targets = knownTargets(root);
    for (const routingCase of parsed.cases) {
      for (const pick of [routingCase.target, routingCase.instead]) {
        const problem = pick && unknownPick(pick, targets);
        if (problem) report(routingFile)(`case "${routingCase.id}": ${problem}`);
      }
    }
    cases.push(...parsed.cases);
  }
  return { cases, scenarios, fixtures, problems };
}

type Targets = { skills: Set<string>; playbooks: Map<string, Set<string>> };

function knownTargets(root: string): Targets {
  const skillsFolder = join(root, "skills");
  const skills = existsSync(skillsFolder)
    ? new Set(
        readdirSync(skillsFolder, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name),
      )
    : new Set<string>();
  const playbooks = new Map<string, Set<string>>();
  for (const file of markdownFiles(root, "skills/thurstack/playbooks")) {
    const fields = parse(frontmatterBlock.exec(read(root, file))?.[1] ?? "") as {
      stages?: { id: string }[];
    } | null;
    playbooks.set(name(file), new Set((fields?.stages ?? []).map((stage) => stage.id)));
  }
  return { skills, playbooks };
}

function unknownPick(pick: Pick, { skills, playbooks }: Targets): string | undefined {
  if (pick.kind === "skill") {
    if (!skills.has(pick.name)) return `skill "${pick.name}" does not exist`;
    return pick.stage ? `${formatPick(pick)}: a skill has no stages` : undefined;
  }
  const stages = playbooks.get(pick.name);
  if (!stages) return `playbook "${pick.name}" does not exist`;
  if (pick.stage && !stages.has(pick.stage)) {
    return `playbook "${pick.name}" has no stage "${pick.stage}"`;
  }
  return undefined;
}

function markdownFiles(root: string, folder: string): string[] {
  const dir = join(root, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file) => `${folder}/${file}`);
}

function name(file: string): string {
  return basename(file, ".md");
}

function read(root: string, file: string): string {
  return readFileSync(join(root, file), "utf8");
}
