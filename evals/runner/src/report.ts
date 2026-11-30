import type { Evals } from "./evals.ts";
import type { Plan, PlannedTask, Skipped } from "./plan.ts";
import { expectedPick, formatPick, type Pick as RoutingPick } from "./routing.ts";
import type { Usage } from "./telemetry.ts";

export type TaskRecord = {
  phase?: string;
  result?: { outcome: string; outputs?: Record<string, unknown>; summary?: string };
};

export type Status = "pass" | "fail" | "not run";

export type Row = {
  task: string;
  case: string;
  run: string;
  harness: string;
  baseline: boolean;
  status: Status;
  detail: string;
  score?: string;
  cost?: number;
  turns?: number;
};

export type Report = {
  rows: Row[];
  markdown: string;
  json: { rows: Row[]; skipped: Skipped[] };
};

type Grade = { run: string; item: string; pass: boolean; evidence?: string };

const statusOrder: Status[] = ["fail", "not run", "pass"];

export function buildReport(
  plan: Plan,
  evals: Evals,
  records: Map<string, TaskRecord>,
  usage: Map<string, Usage>,
): Report {
  const grades = new Map(
    plan.graders.map((grader) => [grader.case, gradesOf(records.get(grader.name))]),
  );
  const rows = plan.tasks
    .map((task): Row => {
      const record = records.get(task.name);
      const judged =
        task.kind === "routing"
          ? routingStatus(evals, task, record)
          : scenarioStatus(evals, task, record, grades.get(task.case) ?? []);
      return {
        task: task.name,
        case: task.case,
        run: task.run ?? "routing",
        harness: task.harness,
        baseline: task.baseline,
        ...judged,
        ...usage.get(task.name),
      };
    })
    .sort(
      (a, b) =>
        Number(a.baseline) - Number(b.baseline) ||
        statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) ||
        a.task.localeCompare(b.task),
    );
  return { rows, markdown: markdown(rows, plan.skipped), json: { rows, skipped: plan.skipped } };
}

function routingStatus(
  evals: Evals,
  task: PlannedTask,
  record: TaskRecord | undefined,
): Pick<Row, "status" | "detail"> {
  const routingCase = evals.cases.find((c) => c.id === task.case)!;
  const unrun = notRun(record);
  if (unrun) return { status: "not run", detail: unrun };
  const picked = String(record!.result!.outputs?.picked ?? "")
    .replaceAll("`", "")
    .trim();
  const expected = expectedPick(routingCase);
  return matches(picked, expected)
    ? { status: "pass", detail: `picked ${picked}` }
    : { status: "fail", detail: `picked ${picked || "nothing"}, expected ${formatPick(expected)}` };
}

function scenarioStatus(
  evals: Evals,
  task: PlannedTask,
  record: TaskRecord | undefined,
  grades: Grade[],
): Pick<Row, "status" | "detail" | "score"> {
  const rubric = evals.scenarios.find((s) => s.name === task.case)!.rubric;
  const mine = grades.filter((grade) => grade.run === task.name);
  const ran = notRun(record);
  const prefix = ran ? `${ran}; ` : "";
  if (mine.length === 0) return { status: "not run", detail: `${prefix}not graded` };
  const failed = rubric
    .map((r) => r.item)
    .filter((item) => !mine.some((grade) => grade.item === item && grade.pass === true));
  const score = `${rubric.length - failed.length}/${rubric.length} items`;
  return failed.length === 0
    ? { status: "pass", detail: `${prefix}${score}`, score }
    : { status: "fail", detail: `${prefix}${score}; failed: ${failed.join(", ")}`, score };
}

function notRun(record: TaskRecord | undefined): string | undefined {
  if (!record) return "no result";
  if (!record.result) return record.phase ? `phase ${record.phase}, no result` : "no result";
  if (record.result.outcome !== "shipped") return `outcome ${record.result.outcome}`;
  return undefined;
}

function matches(picked: string, expected: RoutingPick): boolean {
  const [head = "", stageWord, stage] = picked.split(/\s+/);
  if (head !== `${expected.kind}:${expected.name}`) return false;
  if (!expected.stage) return true;
  return stageWord === "stage" && stage === expected.stage;
}

function gradesOf(record: TaskRecord | undefined): Grade[] {
  const grades = record?.result?.outputs?.grades;
  return Array.isArray(grades) ? grades.filter(isGrade) : [];
}

function isGrade(value: unknown): value is Grade {
  const grade = value as Grade;
  return typeof grade?.run === "string" && typeof grade.item === "string";
}

function markdown(rows: Row[], skipped: Skipped[]): string {
  const baselineOf = (row: Row) =>
    rows.find(
      (b) => b.baseline && b.case === row.case && b.run === row.run && b.harness === row.harness,
    );
  const lines = [
    "| Task | Case | Run | Harness | Result | Baseline | Cost | Turns |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows
      .filter((row) => !row.baseline)
      .map((row) => {
        const baseline = baselineOf(row);
        const cells = [
          row.task,
          row.case,
          row.run,
          row.harness,
          `${row.status}: ${row.detail}`,
          baseline ? (baseline.score ?? baseline.status) : "",
          row.cost === undefined ? "" : row.cost.toFixed(2),
          row.turns === undefined ? "" : String(row.turns),
        ];
        return `|${cells.map((cell) => (cell ? ` ${cell.replaceAll("|", "\\|")} ` : " ")).join("|")}|`;
      }),
  ];
  if (skipped.length > 0) {
    lines.push("", "Not run:", "");
    for (const skip of skipped) {
      lines.push(`- ${skip.case}${skip.run ? ` ${skip.run}` : ""}: ${skip.reason}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
