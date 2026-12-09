import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Evals } from "./evals.ts";
import { baselineArm, type Plan } from "./plan.ts";
import type { Report, Row } from "./report.ts";
import { expectedPick, formatPick } from "./routing.ts";

/** One eval case: a routing case, or one run of a scenario. */
export type DatasetItem = {
  id: string;
  case: string;
  run: string;
  input: string;
  expected: unknown;
};

export type Dataset = { name: string; items: DatasetItem[] };

/** One arm on one harness: the skills from `ref` at `commit`, or the baseline without them. */
export type Experiment = {
  name: string;
  arm: string;
  ref: string;
  commit?: string;
  dirty?: boolean;
  harness: string;
  models: string[];
  skills: Record<string, string>;
};

/** A rubric item or the routing pick (`boolean`, 1 or 0), or cost and turns (`number`). */
export type Score = { name: string; value: number; kind: "boolean" | "number"; comment?: string };

/** One run of one dataset item in an experiment. */
export type RunRecord = {
  item: string;
  task: string;
  repeat: number;
  outcome: string;
  output: string;
  scores: Score[];
};

/**
 * Where a finished eval goes besides report.md and report.json. The runner calls `dataset`
 * once, then `experiment` once per arm and harness with every run of it, and prints the URL
 * `experiment` returns. A module named by THURSTACK_EVAL_EXPORTER default-exports a function
 * that takes the environment and returns one.
 */
export type Exporter = {
  dataset(dataset: Dataset): Promise<void>;
  experiment(experiment: Experiment, records: RunRecord[]): Promise<string | undefined>;
};

export const datasetName = "thurstack-evals";

const langfuseSettings = ["LANGFUSE_HOST", "LANGFUSE_PUBLIC_KEY", "LANGFUSE_SECRET_KEY"];

export async function exporterFromEnv(
  env: Record<string, string | undefined>,
): Promise<Exporter | undefined> {
  const selected = env.THURSTACK_EVAL_EXPORTER?.trim() ?? "";
  if (selected === "" || selected === "none") return undefined;
  if (selected === "langfuse") {
    const missing = langfuseSettings.filter((name) => !env[name]);
    if (missing.length > 0) {
      throw new Error(`THURSTACK_EVAL_EXPORTER=langfuse needs ${missing.join(", ")}`);
    }
    const { langfuseExporter } = await import("./exporters/langfuse.ts");
    return langfuseExporter({
      host: env.LANGFUSE_HOST!,
      publicKey: env.LANGFUSE_PUBLIC_KEY!,
      secretKey: env.LANGFUSE_SECRET_KEY!,
    });
  }
  if (/[/\\]|\.(m?js|ts)$/.test(selected)) {
    const module = (await import(pathToFileURL(resolve(selected)).href)) as {
      default: (env: Record<string, string | undefined>) => Exporter;
    };
    return module.default(env);
  }
  throw new Error(`THURSTACK_EVAL_EXPORTER="${selected}" is not none, langfuse or a module path`);
}

export async function exportReport(
  exporter: Exporter,
  plan: Plan,
  evals: Evals,
  report: Report,
): Promise<{ name: string; url?: string }[]> {
  const itemId = (row: Pick<Row, "case" | "run">) => `thurstack-${row.case}-${row.run}`;
  const items = new Map<string, DatasetItem>();
  for (const row of report.rows) {
    if (!items.has(itemId(row))) items.set(itemId(row), datasetItem(evals, row, itemId(row)));
  }
  const order = new Map(plan.tasks.map((task, index) => [task.name, index]));
  await exporter.dataset({
    name: datasetName,
    items: [...items.values()].sort((a, b) => a.id.localeCompare(b.id)),
  });

  const exported = [];
  const armIds = [...plan.arms.map((arm) => arm.id), baselineArm];
  const harnesses = [...new Set(plan.tasks.map((task) => task.harness))];
  for (const armId of armIds) {
    for (const harness of harnesses) {
      const rows = report.rows
        .filter((row) => row.arm === armId && row.harness === harness)
        .sort((a, b) => order.get(a.task)! - order.get(b.task)!);
      if (rows.length === 0) continue;
      const arm = plan.arms.find((a) => a.id === armId);
      const name = `${armId}-${harness.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      const url = await exporter.experiment(
        {
          name,
          arm: armId,
          ref: arm?.ref ?? "none: the baseline runs without thurstack",
          ...(arm?.commit ? { commit: arm.commit } : {}),
          ...(arm?.dirty ? { dirty: true } : {}),
          harness,
          models: [...new Set(rows.flatMap((row) => row.models ?? []))].sort(),
          skills: arm?.skills ?? {},
        },
        rows.map((row) => ({
          item: itemId(row),
          task: row.task,
          repeat: row.repeat,
          outcome: row.outcome ?? "no result",
          output: row.picked ?? row.detail,
          scores: scoresOf(row),
        })),
      );
      exported.push({ name, ...(url ? { url } : {}) });
    }
  }
  return exported;
}

function datasetItem(evals: Evals, row: Row, id: string): DatasetItem {
  if (row.run === "routing") {
    const routingCase = evals.cases.find((c) => c.id === row.case)!;
    return {
      id,
      case: row.case,
      run: row.run,
      input: routingCase.brief,
      expected: formatPick(expectedPick(routingCase)),
    };
  }
  const scenario = evals.scenarios.find((s) => s.name === row.case)!;
  return {
    id,
    case: row.case,
    run: row.run,
    input: scenario.runs.find((run) => run.id === row.run)!.brief,
    expected: scenario.rubric.map((r) => r.item),
  };
}

function scoresOf(row: Row): Score[] {
  return [
    ...(row.items ?? []).map((item): Score => ({
      name: item.item,
      value: item.pass ? 1 : 0,
      kind: "boolean",
      ...(item.evidence ? { comment: item.evidence } : {}),
    })),
    ...(row.cost === undefined ? [] : [{ name: "cost", value: row.cost, kind: "number" as const }]),
    ...(row.turns === undefined
      ? []
      : [{ name: "turns", value: row.turns, kind: "number" as const }]),
  ];
}
