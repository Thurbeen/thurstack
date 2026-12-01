import { describe, expect, it } from "vitest";
import { readPlaybook } from "../src/playbook-file.ts";
import { freeze, holds, steps, stepOutputs, type TaskStep } from "../src/playbook.ts";
import type { J } from "../src/protocol.ts";

const contract = (name: string): J => {
  const read = readPlaybook(name, {});
  if (!("known" in read)) throw new Error(read.unknown.why);
  return read.known;
};

const shape = (name: string, settings: J = {}) =>
  steps(freeze(contract(name), settings) as J).map((step) =>
    step.kind === "task"
      ? `task:${step.stages.map((s) => s.id).join("+")}${step.reviewSource ? `@${step.reviewSource}` : ""}`
      : `chain:${step.playbook}`,
  );

describe("freezing a playbook into steps", () => {
  it("gives every task stage a Task, keeps inline stages in it and chains playbooks", () => {
    expect(shape("feature")).toEqual(["task:refine", "task:build+review+learn", "chain:release"]);
    expect(shape("design")).toEqual(["task:investigate+options+design", "chain:feature"]);
    expect(shape("release")).toEqual(["task:watch", "chain:bugfix", "chain:incident"]);
    expect(shape("alert")).toEqual(["task:check+diagnose", "chain:incident"]);
    expect(shape("health-sweep")).toEqual(["task:monitor", "chain:incident"]);
    expect(shape("incident")).toEqual(["task:page+diagnose+mitigate", "task:fix", "task:learn"]);
  });

  it("follows the stage modes the settings give", () => {
    expect(shape("feature", { stages: { learn: "off", review: "task" } })).toEqual([
      "task:refine",
      "task:build",
      "task:review",
      "chain:release",
    ]);
    expect(shape("feature", { stages: { refine: "off" } })).toEqual([
      "task:build+review+learn",
      "chain:release",
    ]);
  });

  it("hands review to a ReviewSource under review.mode task, labelling the build step", () => {
    expect(shape("feature", { review: { mode: "task", source: "app" } })).toEqual([
      "task:refine",
      "task:build+learn@app",
      "chain:release",
    ]);
    expect(shape("feature", { review: { mode: "off" } })).toEqual([
      "task:refine",
      "task:build+learn",
      "chain:release",
    ]);
  });

  it("refuses a contract it cannot run", () => {
    expect(freeze({ name: "x", stages: [] }, {})).toEqual({ error: "the playbook has no stages" });
    expect(freeze({ name: "x", stages: [{ id: "a", skill: "s", playbook: "p" }] }, {})).toEqual({
      error: "stage a names both a skill and a playbook",
    });
    expect(freeze(null, {})).toEqual({ error: "the playbook has no stages" });
  });
});

describe("a step's outputs", () => {
  it("are the union of its stages' outputs, optional for an inline stage with a condition", () => {
    const [check] = steps(freeze(contract("alert"), {}) as J);
    expect(stepOutputs(check as TaskStep)).toEqual({
      verdict: { type: "string", required: true },
      findings: { type: "array", required: true },
      rootCause: { type: "string", required: false },
      evidence: { type: "array", required: false },
    });
  });
});

describe("a stage condition", () => {
  it("is read in the form '<output> is [not] <value>' against the outputs so far", () => {
    expect(holds("verdict is degraded", { verdict: "degraded: p99 up" })).toBe(true);
    expect(holds("verdict is degraded", { verdict: "healthy" })).toBe(false);
    expect(holds("decision is not ignore", { decision: "Ticket, medium" })).toBe(true);
    expect(holds("findings is not empty", { findings: [] })).toBe(false);
    expect(holds("findings is empty", {})).toBe(true);
    expect(holds("decision is incident", {})).toBe(false);
  });

  it("cannot be told from prose, so the stage's own Task decides", () => {
    expect(holds("the learn setting is on", {})).toBeNull();
    expect(holds(undefined, {})).toBe(true);
  });
});
