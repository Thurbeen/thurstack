import { join } from "node:path";
import { checkout, type Arm } from "./arms.ts";
import type { Evals } from "./evals.ts";
import type { RoutingCase } from "./routing.ts";
import type { Outputs, Run, Scenario } from "./scenario.ts";

export type PlanOptions = {
  root: string;
  store: string;
  harnesses: string[];
  host: string;
  baselineHost: string;
  graderHarness: string;
  only: string[];
  arms?: Arm[];
  repeat?: number;
  baseline?: boolean;
};

export type Kind = "routing" | "scenario" | "grader";

export type PlannedTask = {
  name: string;
  kind: Kind;
  case: string;
  run?: string;
  harness: string;
  arm: string;
  repeat: number;
  baseline: boolean;
  skills: boolean;
  fixture?: string;
  config: string;
  brief: string;
  outputs: Outputs;
  labels: Record<string, string>;
};

export type Skipped = { case: string; run?: string; reason: string };

export type Plan = {
  arms: Arm[];
  repeat: number;
  configs: { name: string; harness: string; host: string }[];
  tasks: PlannedTask[];
  graders: PlannedTask[];
  skipped: Skipped[];
};

export const label = {
  kind: "thurstack.dev/eval",
  case: "thurstack.dev/eval-case",
  run: "thurstack.dev/eval-run",
  harness: "thurstack.dev/eval-harness",
  baseline: "thurstack.dev/eval-baseline",
  arm: "thurstack.dev/eval-arm",
  repeat: "thurstack.dev/eval-repeat",
};

export const baselineArm = "baseline";

type Placement = { arm: string; repeat: number; suffix: string };

const recordGeneration = "`.status.brief.generation` of `fleet get task <task>`";

export function planEvals(evals: Evals, options: PlanOptions): Plan {
  const select = selector(evals, options.only);
  const tasks: PlannedTask[] = [];
  const graders: PlannedTask[] = [];
  const skipped: Skipped[] = [];
  const arms = options.arms ?? [{ id: checkout, ref: checkout }];
  const repeat = options.repeat ?? 1;
  if (!Number.isInteger(repeat) || repeat < 1)
    throw new Error("--repeat needs a whole number of 1 or more");
  const placements = (withBaseline: boolean): Placement[] =>
    [...arms.map((arm) => arm.id), ...(withBaseline ? [baselineArm] : [])].flatMap((arm) =>
      Array.from({ length: repeat }, (_, index) => ({
        arm,
        repeat: index + 1,
        suffix: `${arm === baselineArm ? "-base" : arms.length > 1 ? `-${arm}` : ""}${repeat > 1 ? `-r${index + 1}` : ""}`,
      })),
    );

  for (const routingCase of evals.cases.filter((c) => select("routing", c.id))) {
    for (const harness of options.harnesses) {
      for (const placement of placements(false)) {
        tasks.push(routingTask(routingCase, harness, placement));
      }
    }
  }
  for (const scenario of evals.scenarios.filter((s) => select("scenarios", s.name))) {
    if (scenario.manual) {
      skipped.push({ case: scenario.name, reason: scenario.manual });
      continue;
    }
    const runs: PlannedTask[] = [];
    for (const run of scenario.runs) {
      if (run.setup) {
        skipped.push({
          case: scenario.name,
          run: run.id,
          reason: `needs a step by hand: ${run.setup}`,
        });
        continue;
      }
      for (const harness of options.harnesses) {
        for (const placement of placements(options.baseline ?? true)) {
          runs.push(scenarioTask(evals, scenario, run, harness, placement));
        }
      }
    }
    if (runs.length === 0) continue;
    tasks.push(...runs);
    graders.push(graderTask(scenario, runs, options));
  }

  const configs = options.harnesses.flatMap((harness) => [
    { name: configName(harness, false), harness, host: options.host },
    { name: configName(harness, true), harness, host: options.baselineHost },
  ]);
  if (!options.harnesses.includes(options.graderHarness)) {
    configs.push({
      name: configName(options.graderHarness, false),
      harness: options.graderHarness,
      host: options.host,
    });
  }
  return { arms, repeat, configs, tasks, graders, skipped };
}

export function runFolder(store: string, task: string): string {
  return join(store, "runs", task);
}

export function readPlan(text: string): Plan {
  const plan = JSON.parse(text) as Partial<Plan> &
    Pick<Plan, "configs" | "tasks" | "graders" | "skipped">;
  const placed = (task: PlannedTask): PlannedTask => ({
    ...task,
    arm: task.arm ?? (task.baseline ? baselineArm : task.kind === "grader" ? "" : checkout),
    repeat: task.repeat ?? 1,
  });
  return {
    ...plan,
    arms: plan.arms ?? [{ id: checkout, ref: checkout }],
    repeat: plan.repeat ?? 1,
    tasks: plan.tasks.map(placed),
    graders: plan.graders.map(placed),
  };
}

function selector(evals: Evals, only: string[]): (group: string, id: string) => boolean {
  for (const name of only) {
    const known =
      name === "routing" ||
      name === "scenarios" ||
      evals.cases.some((c) => c.id === name) ||
      evals.scenarios.some((s) => s.name === name);
    if (!known) {
      throw new Error(
        `nothing is named "${name}": give a routing case id, a scenario name, "routing" or "scenarios"`,
      );
    }
  }
  return (group, id) => only.length === 0 || only.includes(group) || only.includes(id);
}

function routingTask(routingCase: RoutingCase, harness: string, placement: Placement): PlannedTask {
  const name = `r-${routingCase.id}-${slug(harness)}${placement.suffix}`;
  return {
    name,
    kind: "routing",
    case: routingCase.id,
    harness,
    arm: placement.arm,
    repeat: placement.repeat,
    baseline: false,
    skills: true,
    config: configName(harness, false),
    outputs: { picked: { type: "string", required: true } },
    labels: labels("routing", routingCase.id, harness, false, placement),
    brief: [
      "This is a routing eval of thurstack. Do not do the work the request below asks for.",
      "Decide only what you would run for it: one thurstack playbook (and its stage, when the",
      "request names one), one skill, or nothing. Then record your pick and stop:",
      "",
      `    fleet result ${name} --generation <g> --outcome shipped --output 'picked="<pick>"'`,
      "",
      "where <pick> is `playbook:<name>`, `playbook:<name> stage <id>`, `skill:<name>` or `none`,",
      `and <g> is ${recordGeneration.replace("<task>", name)}.`,
      "",
      "Request:",
      "",
      quote(routingCase.brief),
    ].join("\n"),
  };
}

function scenarioTask(
  evals: Evals,
  scenario: Scenario,
  run: Run,
  harness: string,
  placement: Placement,
): PlannedTask {
  const baseline = placement.arm === baselineArm;
  const name = `s-${scenario.name}-${run.id}-${slug(harness)}${placement.suffix}`;
  const fixture = run.fixture ?? scenario.fixture;
  const input = fixture ? evals.fixtures.get(fixture)?.input : undefined;
  const brief = input === undefined ? run.brief : run.brief.replace("{{input}}", quote(input));
  return {
    name,
    kind: "scenario",
    case: scenario.name,
    run: run.id,
    harness,
    arm: placement.arm,
    repeat: placement.repeat,
    baseline,
    skills: !baseline,
    ...(fixture ? { fixture } : {}),
    config: configName(harness, baseline),
    outputs: run.outputs,
    labels: {
      ...labels("scenario", scenario.name, harness, baseline, placement),
      [label.run]: run.id,
    },
    brief: [brief, "", "---", "", finishLine(name, run.outputs)].join("\n"),
  };
}

function graderTask(scenario: Scenario, runs: PlannedTask[], options: PlanOptions): PlannedTask {
  const name = `g-${scenario.name}`;
  const fixtures = [...new Set(runs.flatMap((run) => (run.fixture ? [run.fixture] : [])))];
  return {
    name,
    kind: "grader",
    case: scenario.name,
    harness: options.graderHarness,
    arm: "",
    repeat: 1,
    baseline: false,
    skills: false,
    config: configName(options.graderHarness, false),
    outputs: { grades: { type: "array", required: true } },
    labels: labels("grader", scenario.name, options.graderHarness, false),
    brief: [
      `Grade the eval scenario \`${scenario.name}\` (${scenario.title}). You did not run it, and`,
      "nothing you do may change the runs.",
      "",
      `The scenario, with its Expected and Rubric sections: ${join(options.root, "evals/scenarios", `${scenario.name}.md`)}`,
      ...fixtures.map(
        (fixture) =>
          `The fixture, with what it keeps for the grader: ${join(options.root, "evals/fixtures", `${fixture}.md`)}`,
      ),
      "",
      "The runs. Fleet keeps each one's Task, session and folder until the eval store is deleted.",
      "A folder holds the checkout in `repo/`, and `origin.git` and `forge-calls.log` when the",
      "fixture has a stand-in forge. `fleet get task <name>` shows a run's result and declarations.",
      "",
      ...runs.map(
        (run) =>
          `- \`${run.name}\`: run \`${run.run}\` on ${run.harness}, ${run.baseline ? "the baseline without thurstack" : "with thurstack"}; folder ${runFolder(options.store, run.name)}`,
      ),
      "",
      "For every run and every rubric item, decide pass or fail from the evidence the item names.",
      "An item whose evidence you cannot find fails. Then record every grade and stop:",
      "",
      `    fleet result ${name} --generation <g> --outcome shipped --output 'grades=[{"run": "<run name>", "item": "<rubric item>", "pass": true, "evidence": "<what you saw>"}]'`,
      "",
      `where <g> is ${recordGeneration.replace("<task>", name)}.`,
    ].join("\n"),
  };
}

function finishLine(name: string, outputs: Outputs): string {
  const named = Object.entries(outputs).map(
    ([output, { type, required }]) => `\`${output}\` (${type}${required ? ", required" : ""})`,
  );
  return [
    "When you are done, or cannot go on, record the outcome and stop:",
    "",
    `    fleet result ${name} --generation <g> --outcome <shipped|stuck|failed|not-applicable> --summary '<what happened>'`,
    "",
    `where <g> is ${recordGeneration.replace("<task>", name)}.`,
    ...(named.length > 0
      ? [`Add \`--output <name>=<JSON value>\` for each of: ${named.join(", ")}.`]
      : []),
  ].join("\n");
}

function labels(
  kind: Kind,
  id: string,
  harness: string,
  baseline: boolean,
  placement?: Placement,
): Record<string, string> {
  return {
    [label.kind]: kind,
    [label.case]: id,
    [label.harness]: slug(harness),
    [label.baseline]: String(baseline),
    ...(placement ? { [label.arm]: placement.arm, [label.repeat]: String(placement.repeat) } : {}),
  };
}

function configName(harness: string, baseline: boolean): string {
  return `eval-${slug(harness)}${baseline ? "-base" : ""}`;
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function quote(text: string): string {
  return text
    .trimEnd()
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}
