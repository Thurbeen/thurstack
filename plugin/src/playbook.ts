import type { J } from "./protocol.ts";

export type Mode = "inline" | "task" | "off";

export type FrozenStage = {
  id: string;
  skill?: string;
  playbook?: string;
  mode: Mode;
  then?: string;
  when?: string;
  outputs: Record<string, string>;
  reviewSource?: string;
};

export type Frozen = { name: string; group: string; stages: FrozenStage[] };

export type TaskStep = { kind: "task"; id: string; stages: FrozenStage[]; reviewSource?: string };
export type ChainStep = { kind: "chain"; id: string; playbook: string; when?: string };
export type Step = TaskStep | ChainStep;

export type Output = { type: string; required: boolean };

export type StageSettings = {
  stages?: Record<string, Mode>;
  review?: { mode?: Mode; source?: string };
};

const REVIEW_SKILL = "review";

export function freeze(contract: J, settings: StageSettings): Frozen | { error: string } {
  const raw: J[] = Array.isArray(contract?.stages) ? contract.stages : [];
  if (!raw.length) return { error: "the playbook has no stages" };
  const stages: FrozenStage[] = [];
  for (const [index, stage] of raw.entries()) {
    if (stage.skill && stage.playbook) {
      return { error: `stage ${stage.id} names both a skill and a playbook` };
    }
    stages.push({
      id: String(stage.id),
      ...(stage.skill ? { skill: String(stage.skill) } : {}),
      ...(stage.playbook ? { playbook: String(stage.playbook) } : {}),
      ...(stage.then ? { then: String(stage.then) } : {}),
      ...(stage.when ? { when: String(stage.when) } : {}),
      outputs: stage.outputs ?? {},
      ...resolveMode(stage, index, settings),
    });
  }
  return { name: String(contract.name), group: String(contract.group), stages };
}

function resolveMode(stage: J, index: number, settings: StageSettings) {
  const explicit = settings.stages?.[stage.id];
  if (explicit) return { mode: explicit };
  const review = settings.review?.mode;
  if (stage.skill === REVIEW_SKILL && index > 0 && review) {
    if (review === "task" && settings.review?.source) {
      return { mode: "off" as Mode, reviewSource: settings.review.source };
    }
    if (review !== "task") return { mode: review };
  }
  return { mode: (stage.mode ?? "task") as Mode };
}

export function steps(frozen: Frozen): Step[] {
  const result: Step[] = [];
  let current: TaskStep | null = null;
  for (const stage of frozen.stages) {
    if (stage.mode === "off") {
      if (stage.reviewSource && current) current.reviewSource = stage.reviewSource;
      continue;
    }
    const first = result.length === 0;
    if (stage.mode === "inline" && current && !first) {
      current.stages.push(stage);
      continue;
    }
    if (stage.playbook && stage.mode === "task" && !first) {
      result.push({
        kind: "chain",
        id: stage.id,
        playbook: stage.playbook,
        ...(stage.when ? { when: stage.when } : {}),
      });
      current = null;
      continue;
    }
    current = { kind: "task", id: stage.id, stages: [stage] };
    result.push(current);
  }
  return result;
}

export function stepOutputs(step: TaskStep): Record<string, Output> {
  const outputs: Record<string, Output> = {};
  for (const [index, stage] of step.stages.entries()) {
    const optional = index > 0 && stage.when !== undefined;
    for (const [name, declared] of Object.entries(stage.outputs)) {
      const type = declared.replace(/!$/, "");
      outputs[name] = { type, required: declared.endsWith("!") && !optional };
    }
  }
  return outputs;
}

const CONDITION = /^([a-z][A-Za-z0-9]*) is (not )?([a-z][a-z0-9-]*)$/;

export function holds(when: string | undefined, outputs: Record<string, unknown>): boolean | null {
  if (when === undefined) return true;
  const parts = CONDITION.exec(when.trim());
  if (!parts) return null;
  const [, name, negated, expected] = parts;
  const value = outputs[name!];
  const matches = expected === "empty" ? isEmpty(value) : firstWord(value) === expected;
  return negated ? !matches : matches;
}

function isEmpty(value: unknown): boolean {
  if (value == null || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

function firstWord(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return /^[a-z0-9-]+/.exec(value.trim().toLowerCase())?.[0] ?? null;
}
