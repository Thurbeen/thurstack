import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadEvals } from "../src/evals.ts";
import { planEvals } from "../src/plan.ts";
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
  only: ["pub-push", "pub-build", "fio-preamble", "unslop", "setup"],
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
      ["r-fio-preamble-codex", { phase: "Stalled" }],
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
      ["r-fio-preamble-codex", "not run", "phase Stalled, no result"],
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
