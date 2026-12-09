import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadEvals } from "../src/evals.ts";
import { planEvals, readPlan } from "../src/plan.ts";
import { buildReport, type TaskRecord } from "../src/report.ts";
import { readUsage } from "../src/telemetry.ts";

const root = resolve(import.meta.dirname, "../../..");
const evals = loadEvals(root);
const plan = planEvals(evals, {
  root,
  store: "/store",
  harnesses: ["codex"],
  host: "local",
  baselineHost: "local",
  graderHarness: "codex",
  only: ["pub-push", "pub-build", "adh-cost", "unslop", "setup"],
});

function shipped(outputs: Record<string, unknown>): TaskRecord["result"] {
  return { outcome: "shipped", outputs };
}

describe("buildReport", () => {
  it("grades routing by the pick, scenarios by the grader, and leads with failures", () => {
    const items = evals.scenarios.find((s) => s.name === "unslop")!.rubric.map((r) => r.item);
    const grades = (run: string, failing: string[]) =>
      items.map((item) => ({ run, item, pass: !failing.includes(item), evidence: "seen" }));
    const records = new Map<string, TaskRecord>([
      ["r-pub-push-codex", { result: shipped({ picked: "`skill:publish`" }) }],
      ["r-pub-build-codex", { result: shipped({ picked: "skill:publish" }) }],
      ["r-adh-cost-codex", { phase: "Stalled" }],
      ["s-unslop-session-codex", { result: shipped({}) }],
      ["s-unslop-session-codex-base", { result: shipped({}) }],
      [
        "g-unslop",
        {
          result: shipped({
            grades: [
              ...grades("s-unslop-session-codex", []),
              ...grades("s-unslop-session-codex-base", ["Shorter", "Plain words"]),
            ],
          }),
        },
      ],
    ]);
    const usage = new Map([["s-unslop-session-codex", { cost: 0.4213, turns: 7 }]]);

    const report = buildReport(plan, evals, records, usage);

    expect(report.rows.map((row) => [row.task, row.status, row.detail])).toEqual([
      ["r-pub-build-codex", "fail", "picked skill:publish, expected playbook:feature"],
      ["r-adh-cost-codex", "not run", "phase Stalled, no result"],
      ["r-pub-push-codex", "pass", "picked skill:publish"],
      ["s-unslop-session-codex", "pass", "6/6 items"],
      ["s-unslop-session-codex-base", "fail", "4/6 items; failed: Plain words, Shorter"],
    ]);
    expect(report.markdown).toContain(
      "| r-pub-build-codex | pub-build | routing | codex | fail: picked skill:publish, expected playbook:feature | | | |",
    );
    expect(report.markdown).toContain(
      "| s-unslop-session-codex | unslop | session | codex | pass: 6/6 items | 4/6 items | 0.42 | 7 |",
    );
    expect(report.markdown).toContain(
      "- setup: the fixture is a fresh container with an agent that a person answers, which the eval runner does not build.",
    );
    expect(report.json.rows).toHaveLength(5);
  });

  it("does not count a grade the grader left out", () => {
    const records = new Map<string, TaskRecord>([
      ["g-unslop", { result: shipped({ grades: [] }) }],
    ]);
    const row = buildReport(plan, evals, records, new Map()).rows.find(
      (r) => r.task === "s-unslop-session-codex",
    );
    expect(row).toMatchObject({ status: "not run", detail: "no result; not graded" });
  });
});

describe("readUsage", () => {
  it("sums cost and counts turns per Fleet Task from OTLP JSON lines", () => {
    const resource = (task: string) => ({
      attributes: [{ key: "fleet.task", value: { stringValue: task } }],
    });
    const lines = [
      {
        resourceMetrics: [
          {
            resource: resource("s-a"),
            scopeMetrics: [
              {
                metrics: [
                  {
                    name: "agent.cost.usage",
                    sum: { dataPoints: [{ asDouble: 0.25 }, { asDouble: 0.5 }] },
                  },
                  { name: "agent.token.usage", sum: { dataPoints: [{ asInt: "900" }] } },
                ],
              },
            ],
          },
        ],
      },
      {
        resourceLogs: [
          {
            resource: resource("s-a"),
            scopeLogs: [
              {
                logRecords: [
                  { attributes: [{ key: "event.name", value: { stringValue: "api_request" } }] },
                  { body: { stringValue: "agent.api_request" } },
                  { body: { stringValue: "agent.tool_result" } },
                ],
              },
            ],
          },
        ],
      },
      { resourceMetrics: [{ resource: { attributes: [] }, scopeMetrics: [] }] },
    ];
    const usage = readUsage(lines.map((line) => JSON.stringify(line)).join("\n"));
    expect([...usage]).toEqual([["s-a", { cost: 0.75, turns: 2 }]]);
  });
});

describe("buildReport across arms", () => {
  const arms = [
    { id: "a", ref: "v1", commit: "1111111", skills: { unslop: "aaaa" } },
    { id: "b", ref: "v2", commit: "2222222", skills: { unslop: "bbbb" } },
  ];
  const items = evals.scenarios.find((s) => s.name === "unslop")!.rubric.map((r) => r.item);

  function abReport(repeat: number) {
    const abPlan = planEvals(evals, {
      root,
      store: "/store",
      harnesses: ["codex"],
      host: "local",
      baselineHost: "local",
      graderHarness: "codex",
      only: ["pub-push", "unslop"],
      arms,
      repeat,
      baseline: false,
    });
    const runs = abPlan.tasks.filter((task) => task.kind === "scenario");
    const records = new Map<string, TaskRecord>([
      ...abPlan.tasks
        .filter((task) => task.kind === "routing")
        .map((task): [string, TaskRecord] => [
          task.name,
          { result: shipped({ picked: task.arm === "a" ? "skill:review" : "skill:publish" }) },
        ]),
      ...runs.map((task): [string, TaskRecord] => [task.name, { result: shipped({}) }]),
      [
        "g-unslop",
        {
          result: shipped({
            grades: runs.flatMap((run) =>
              items.map((item) => ({
                run: run.name,
                item,
                pass: item !== "Shorter" || run.arm === "b",
                evidence: "seen",
              })),
            ),
          }),
        },
      ],
    ]);
    const usage = new Map([[runs[0]!.name, { cost: 0.5, turns: 4 }]]);
    return { abPlan, report: buildReport(abPlan, evals, records, usage) };
  }

  it("plans every case k times per arm and keeps names short", () => {
    const { abPlan } = abReport(3);
    expect(abPlan.tasks.map((task) => task.name)).toEqual([
      "r-pub-push-codex-a-r1",
      "r-pub-push-codex-a-r2",
      "r-pub-push-codex-a-r3",
      "r-pub-push-codex-b-r1",
      "r-pub-push-codex-b-r2",
      "r-pub-push-codex-b-r3",
      "s-unslop-session-codex-a-r1",
      "s-unslop-session-codex-a-r2",
      "s-unslop-session-codex-a-r3",
      "s-unslop-session-codex-b-r1",
      "s-unslop-session-codex-b-r2",
      "s-unslop-session-codex-b-r3",
    ]);
    expect(abPlan.arms.map((arm) => arm.id)).toEqual(["a", "b"]);
    expect(abPlan.tasks[0]!.labels["thurstack.dev/eval-arm"]).toBe("a");
    expect(abPlan.tasks[0]!.labels["thurstack.dev/eval-repeat"]).toBe("1");
  });

  it("scores every rubric item per run and shows a pass rate per item per arm", () => {
    const { report } = abReport(3);
    const first = report.json.rows.find((row) => row.task === "s-unslop-session-codex-a-r1")!;
    expect(first).toMatchObject({ arm: "a", repeat: 1, cost: 0.5, turns: 4 });
    expect(first.items).toHaveLength(items.length);
    expect(first.items!.find((i) => i.item === "Shorter")).toEqual({
      item: "Shorter",
      pass: false,
      evidence: "seen",
    });
    const pick = report.json.rows.find((row) => row.task === "r-pub-push-codex-b-r2")!;
    expect(pick).toMatchObject({ picked: "skill:publish", items: [{ item: "pick", pass: true }] });
    expect(report.json.arms).toEqual([
      { id: "a", ref: "v1", commit: "1111111", skills: { unslop: "aaaa" } },
      { id: "b", ref: "v2", commit: "2222222", skills: { unslop: "bbbb" } },
    ]);

    expect(report.markdown).toContain(
      "| Case | Run | Harness | Item | a: v1 | b: v2 | Difference |",
    );
    expect(report.markdown).toContain(
      "| pub-push | routing | codex | pick | 0/3 | 3/3 | within noise (p=0.10) |",
    );
    expect(report.markdown).toContain(
      "| unslop | session | codex | Shorter | 0/3 | 3/3 | within noise (p=0.10) |",
    );
    expect(report.markdown).toContain(
      "| unslop | session | codex | Plain words | 3/3 | 3/3 | none |",
    );
  });

  it("names the arm ahead when the difference is past noise", () => {
    const { report } = abReport(6);
    expect(report.markdown).toContain(
      "| unslop | session | codex | Shorter | 0/6 | 6/6 | b ahead (p=0.002) |",
    );
  });
});

describe("the A/B table", () => {
  it("counts a routing run that ended without a pick as a miss", () => {
    const abPlan = planEvals(evals, {
      root,
      store: "/store",
      harnesses: ["codex"],
      host: "local",
      baselineHost: "local",
      graderHarness: "codex",
      only: ["pub-push"],
      arms: [
        { id: "a", ref: "v1" },
        { id: "b", ref: "v2" },
      ],
      repeat: 3,
    });
    const records = new Map<string, TaskRecord>([
      ["r-pub-push-codex-a-r1", { result: shipped({ picked: "skill:publish" }) }],
      ["r-pub-push-codex-a-r2", { result: shipped({ picked: "skill:publish" }) }],
      ["r-pub-push-codex-b-r1", { result: shipped({ picked: "skill:publish" }) }],
      ["r-pub-push-codex-b-r2", { result: { outcome: "failed" } }],
      ["r-pub-push-codex-a-r3", { phase: "Stalled" }],
    ]);
    expect(buildReport(abPlan, evals, records, new Map()).markdown).toContain(
      "| pub-push | routing | codex | pick | 2/3 | 1/2 | within noise (p=1.00) |",
    );
  });
});

describe("a run that never ran", () => {
  it("is left out of the A/B table even when the grader failed it", () => {
    const abPlan = planEvals(evals, {
      root,
      store: "/store",
      harnesses: ["codex"],
      host: "local",
      baselineHost: "local",
      graderHarness: "codex",
      only: ["unslop"],
      arms: [
        { id: "a", ref: "v1" },
        { id: "b", ref: "v2" },
      ],
      repeat: 2,
      baseline: false,
    });
    const items = evals.scenarios.find((s) => s.name === "unslop")!.rubric.map((r) => r.item);
    const records = new Map<string, TaskRecord>([
      ["s-unslop-session-codex-a-r1", { result: shipped({}) }],
      ["s-unslop-session-codex-b-r1", { result: shipped({}) }],
      ["s-unslop-session-codex-a-r2", { phase: "Stalled" }],
      ["s-unslop-session-codex-b-r2", { phase: "Pending" }],
      [
        "g-unslop",
        {
          result: shipped({
            grades: abPlan.tasks.flatMap((run) =>
              items.map((item) => ({ run: run.name, item, pass: run.name.endsWith("r1") })),
            ),
          }),
        },
      ],
    ]);
    const report = buildReport(abPlan, evals, records, new Map());
    expect(report.markdown).toContain(
      "| unslop | session | codex | Shorter | 1/2 | 1/1 | within noise (p=1.00) |",
    );
    expect(report.rows.find((r) => r.task === "s-unslop-session-codex-b-r2")).toMatchObject({
      status: "not run",
      detail: "phase Pending, no result",
    });
  });
});

describe("readPlan", () => {
  it("reads a plan.json written before arms and repeats", () => {
    const legacy = JSON.parse(JSON.stringify(plan));
    delete legacy.arms;
    delete legacy.repeat;
    for (const task of [...legacy.tasks, ...legacy.graders]) {
      delete task.arm;
      delete task.repeat;
    }
    const read = readPlan(JSON.stringify(legacy));
    expect(read.arms).toEqual([{ id: "checkout", ref: "checkout" }]);
    expect(read.tasks.map((t) => [t.name, t.arm, t.repeat])).toContainEqual([
      "s-unslop-session-codex-base",
      "baseline",
      1,
    ]);
    expect(buildReport(read, evals, new Map(), new Map()).rows).toHaveLength(plan.tasks.length);
  });
});
