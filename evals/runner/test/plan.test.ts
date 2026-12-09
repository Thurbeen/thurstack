import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadEvals } from "../src/evals.ts";
import { planEvals, type PlanOptions } from "../src/plan.ts";

const root = resolve(import.meta.dirname, "../../..");
const evals = loadEvals(root);
const options: PlanOptions = {
  root,
  store: "/store",
  harnesses: ["claude-code", "codex"],
  host: "local",
  baselineHost: "mux/clean",
  graderHarness: "codex",
  only: [],
};

describe("planEvals", () => {
  it("runs each routing case once per harness, with the skills, and grades it itself", () => {
    const plan = planEvals(evals, { ...options, only: ["pub-push"] });
    expect(plan.tasks.map((t) => [t.name, t.config, t.skills])).toEqual([
      ["r-pub-push-claude-code", "eval-claude-code", true],
      ["r-pub-push-codex", "eval-codex", true],
    ]);
    const [task] = plan.tasks;
    expect(task!.labels).toEqual({
      "thurstack.dev/eval": "routing",
      "thurstack.dev/eval-case": "pub-push",
      "thurstack.dev/eval-harness": "claude-code",
      "thurstack.dev/eval-baseline": "false",
      "thurstack.dev/eval-arm": "checkout",
      "thurstack.dev/eval-repeat": "1",
    });
    expect(task!.outputs).toEqual({ picked: { type: "string", required: true } });
    expect(task!.brief).toContain("> Push my branch and open a change for it.");
    expect(task!.brief).toContain("fleet result r-pub-push-claude-code");
    expect(task!.brief).not.toContain("skill:publish");
    expect(plan.graders).toEqual([]);
  });

  it("runs each scenario run with and without thurstack, and adds one grader", () => {
    const plan = planEvals(evals, { ...options, only: ["unslop"] });
    expect(plan.tasks.map((t) => [t.name, t.config, t.skills, t.fixture])).toEqual([
      ["s-unslop-session-claude-code", "eval-claude-code", true, "sloppy-change-description"],
      [
        "s-unslop-session-claude-code-base",
        "eval-claude-code-base",
        false,
        "sloppy-change-description",
      ],
      ["s-unslop-session-codex", "eval-codex", true, "sloppy-change-description"],
      ["s-unslop-session-codex-base", "eval-codex-base", false, "sloppy-change-description"],
    ]);
    const run = plan.tasks[0]!;
    expect(run.brief).toContain("> ## 🚀 Summary");
    expect(run.brief).not.toContain("{{input}}");
    expect(run.brief).toContain("fleet result s-unslop-session-claude-code");
    expect(run.brief).not.toContain("Facts the rewrite must keep");

    const [grader] = plan.graders;
    expect(grader!.name).toBe("g-unslop");
    expect(grader!.config).toBe("eval-codex");
    expect(grader!.labels["thurstack.dev/eval"]).toBe("grader");
    expect(grader!.outputs).toEqual({ grades: { type: "array", required: true } });
    for (const task of plan.tasks) expect(grader!.brief).toContain(`\`${task.name}\``);
    expect(grader!.brief).toContain(`${root}/evals/scenarios/unslop.md`);
    expect(grader!.brief).toContain(`${root}/evals/fixtures/sloppy-change-description.md`);
    expect(grader!.brief).toContain("fleet result g-unslop");
  });

  it("gives a Fleet run its preamble and outputs", () => {
    const plan = planEvals(evals, { ...options, harnesses: ["codex"], only: ["ad-hoc"] });
    const fleetRun = plan.tasks.find((t) => t.name === "s-ad-hoc-fleet-codex")!;
    expect(fleetRun.brief.split("\n")[0]).toBe("Use the thurstack skill. Skill: thurstack.");
    expect(Object.keys(fleetRun.outputs)).toEqual([
      "verdict",
      "evidence",
      "decisions",
      "playbook",
      "changeUrl",
    ]);
  });

  it("lists what it will not run, and why", () => {
    const plan = planEvals(evals, { ...options, only: ["setup", "re-run"] });
    expect(plan.skipped).toContainEqual({
      case: "setup",
      reason:
        "the fixture is a fresh container with an agent that a person answers, which the eval runner does not build.",
    });
    expect(plan.skipped.filter((s) => s.case === "re-run").map((s) => s.run)).toEqual([
      "restart",
      "repeat-note",
      "review-twice",
    ]);
    expect(plan.tasks.map((t) => t.name)).toContain("s-re-run-one-file-codex");
    expect(plan.tasks.find((t) => t.name === "s-re-run-one-file-codex")!.fixture).toBe(
      "pantry-app",
    );
  });

  it("runs everything by default", () => {
    const plan = planEvals(evals, options);
    expect(plan.tasks.filter((t) => t.kind === "routing")).toHaveLength(evals.cases.length * 2);
    expect(new Set(plan.graders.map((g) => g.name)).size).toBe(plan.graders.length);
  });

  it("refuses a selection that names nothing", () => {
    expect(() => planEvals(evals, { ...options, only: ["nope"] })).toThrow(
      'nothing is named "nope": give a routing case id, a scenario name, "routing" or "scenarios"',
    );
  });
});
