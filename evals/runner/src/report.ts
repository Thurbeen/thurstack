import type { Arm } from "./arms.ts";
import type { Evals } from "./evals.ts";
import { baselineArm, type Plan, type PlannedTask, type Skipped } from "./plan.ts";
import { fisherExact } from "./stats.ts";
import { expectedPick, formatPick, type Pick as RoutingPick } from "./routing.ts";
import type { Usage } from "./telemetry.ts";

export type TaskRecord = {
  phase?: string;
  result?: { outcome: string; outputs?: Record<string, unknown>; summary?: string };
};

export type Status = "pass" | "fail" | "not run";

export type ItemResult = { item: string; pass: boolean; evidence?: string };

export type Row = {
  task: string;
  case: string;
  run: string;
  harness: string;
  arm: string;
  repeat: number;
  baseline: boolean;
  status: Status;
  outcome?: string;
  detail: string;
  picked?: string;
  items?: ItemResult[];
  score?: string;
  cost?: number;
  turns?: number;
  models?: string[];
};

export type Report = {
  rows: Row[];
  markdown: string;
  json: { arms: Arm[]; repeat: number; rows: Row[]; skipped: Skipped[] };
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
        arm: task.arm,
        repeat: task.repeat,
        baseline: task.baseline,
        ...(record?.result ? { outcome: record.result.outcome } : {}),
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
  const comparison = abTable(plan, evals, rows);
  return {
    rows,
    markdown: `${comparison}${markdown(rows, plan.skipped)}`,
    json: { arms: plan.arms, repeat: plan.repeat, rows, skipped: plan.skipped },
  };
}

function routingStatus(
  evals: Evals,
  task: PlannedTask,
  record: TaskRecord | undefined,
): Pick<Row, "status" | "detail" | "picked" | "items"> {
  const routingCase = evals.cases.find((c) => c.id === task.case)!;
  const unrun = notRun(record);
  if (unrun) {
    const missed = ended(record) ? { items: [{ item: pickItem, pass: false }] } : {};
    return { status: "not run", detail: unrun, ...missed };
  }
  const picked = String(record!.result!.outputs?.picked ?? "")
    .replaceAll("`", "")
    .trim();
  const expected = expectedPick(routingCase);
  const pass = matches(picked, expected);
  const judged = { picked, items: [{ item: pickItem, pass }] };
  return pass
    ? { status: "pass", detail: `picked ${picked}`, ...judged }
    : {
        status: "fail",
        detail: `picked ${picked || "nothing"}, expected ${formatPick(expected)}`,
        ...judged,
      };
}

function scenarioStatus(
  evals: Evals,
  task: PlannedTask,
  record: TaskRecord | undefined,
  grades: Grade[],
): Pick<Row, "status" | "detail" | "score" | "items"> {
  const rubric = evals.scenarios.find((s) => s.name === task.case)!.rubric;
  const mine = grades.filter((grade) => grade.run === task.name);
  const ran = notRun(record);
  const prefix = ran ? `${ran}; ` : "";
  if (mine.length === 0) return { status: "not run", detail: `${prefix}not graded` };
  if (!ended(record)) return { status: "not run", detail: ran! };
  const items = rubric.map(({ item }): ItemResult => {
    const grade = mine.find((g) => g.item === item);
    return {
      item,
      pass: grade?.pass === true,
      ...(grade?.evidence ? { evidence: grade.evidence } : {}),
    };
  });
  const failed = items.filter((i) => !i.pass).map((i) => i.item);
  const score = `${rubric.length - failed.length}/${rubric.length} items`;
  return failed.length === 0
    ? { status: "pass", detail: `${prefix}${score}`, score, items }
    : { status: "fail", detail: `${prefix}${score}; failed: ${failed.join(", ")}`, score, items };
}

function ended(record: TaskRecord | undefined): boolean {
  return record?.result !== undefined || record?.phase === "Stalled";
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

const pickItem = "pick";
const noise = 0.05;

function abTable(plan: Plan, evals: Evals, rows: Row[]): string {
  const columns = [
    ...plan.arms.map((arm) => ({
      id: arm.id,
      title: arm.id === arm.ref ? arm.id : `${arm.id}: ${arm.ref}`,
    })),
    ...(rows.some((row) => row.arm === baselineArm)
      ? [{ id: baselineArm, title: baselineArm }]
      : []),
  ];
  if (columns.length < 2) return "";
  const groups = new Map<string, Row[]>();
  for (const task of plan.tasks) {
    const row = rows.find((r) => r.task === task.name)!;
    const key = [row.case, row.run, row.harness].join("\u0000");
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const lines = [
    `Pass rate per item and arm over ${plan.repeat} run${plan.repeat === 1 ? "" : "s"} each; a run that never ended (no result, not stalled) or has no grade is left out, and a routing run that ended without a pick counts as a miss. A difference is within noise when Fisher's exact test (two-sided) gives p ≥ ${noise}.`,
    "",
    `| Case | Run | Harness | Item | ${columns.map((c) => c.title).join(" | ")} | Difference |`,
    `| --- | --- | --- | --- | ${columns.map(() => "---").join(" | ")} | --- |`,
  ];
  for (const group of groups.values()) {
    const { case: id, run, harness } = group[0]!;
    const items =
      run === "routing"
        ? [pickItem]
        : evals.scenarios.find((s) => s.name === id)!.rubric.map((r) => r.item);
    for (const item of items) {
      const tallies = columns.map((column) => {
        const results = group
          .filter((row) => row.arm === column.id)
          .flatMap((row) => row.items?.filter((i) => i.item === item) ?? []);
        return {
          arm: column.id,
          runs: results.length,
          passes: results.filter((i) => i.pass).length,
        };
      });
      const cells = [
        id,
        run,
        harness,
        item,
        ...tallies.map((t) => (t.runs === 0 ? "" : `${t.passes}/${t.runs}`)),
        difference(tallies[0]!, tallies[1]!),
      ];
      lines.push(
        `|${cells.map((cell) => (cell ? ` ${cell.replaceAll("|", "\\|")} ` : " ")).join("|")}|`,
      );
    }
  }
  return `${lines.join("\n")}\n\n`;
}

type Tally = { arm: string; runs: number; passes: number };

function difference(first: Tally, second: Tally): string {
  if (first.runs === 0 || second.runs === 0) return "";
  if (first.passes * second.runs === second.passes * first.runs) return "none";
  const p = fisherExact(
    first.passes,
    first.runs - first.passes,
    second.passes,
    second.runs - second.passes,
  );
  const shown = p >= 0.01 ? p.toFixed(2) : p >= 0.001 ? p.toFixed(3) : "<0.001";
  if (p >= noise) return `within noise (p=${shown})`;
  const ahead = first.passes / first.runs > second.passes / second.runs ? first : second;
  return `${ahead.arm} ahead (p${shown.startsWith("<") ? "" : "="}${shown})`;
}

function markdown(rows: Row[], skipped: Skipped[]): string {
  const baselineOf = (row: Row) =>
    rows.find(
      (b) =>
        b.baseline &&
        b.case === row.case &&
        b.run === row.run &&
        b.harness === row.harness &&
        b.repeat === row.repeat,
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
