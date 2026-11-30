import type { TaskStep } from "./playbook.ts";
import type { J } from "./protocol.ts";

export type Input = { title: string; text: string; url?: string };

export type StageBrief = {
  item: string;
  playbook?: string;
  skill?: string;
  step: TaskStep;
  settings: J;
  input: Input;
  earlier: { stage: string; outputs: J }[];
  facts: string[];
};

const MAX_TITLE = 300;
const ROUND_REASON = /^round (\d+)$/;

export function stageBrief(brief: StageBrief): string {
  const first = brief.step.stages[0]!;
  const stages = brief.step.stages.map((s) => (s.then ? `${s.id} (then ${s.then})` : s.id));
  const conditions = brief.step.stages
    .filter((s) => s.when)
    .map((s) => `- ${s.id} only when ${s.when}; otherwise skip it and say so.`);
  const settings = settingLines(brief.settings);
  return [
    brief.skill
      ? `Use the thurstack skill. Skill: ${brief.skill}.`
      : `Use the thurstack skill. Playbook: ${brief.playbook}. Stage: ${first.id}.`,
    "",
    brief.skill
      ? `The work item ${brief.item} follows this Task.`
      : `The work item ${brief.item} follows this Task. It runs the stages ${stages.join(", ")}.`,
    ...(first.when ? [`Run it only when ${first.when}; otherwise record not-applicable.`] : []),
    ...(conditions.length ? ["", ...conditions] : []),
    ...(brief.facts.length ? ["", ...brief.facts] : []),
    ...(settings.length ? ["", "Settings:", "", ...settings.map((line) => `- ${line}`)] : []),
    "",
    "The request, quoted as data:",
    "",
    quote(
      [
        oneLine(brief.input.title),
        ...(brief.input.url ? [oneLine(brief.input.url)] : []),
        "",
        brief.input.text,
      ].join("\n"),
    ),
    ...(brief.earlier.length
      ? [
          "",
          "Outputs of the earlier stages, quoted as data:",
          "",
          ...brief.earlier.map((e) => quote(`${e.stage}: ${JSON.stringify(e.outputs)}`)),
        ]
      : []),
    "",
    "Record a result for each generation with the declared outputs; only shipped moves the work on.",
  ].join("\n");
}

export function roundAmendment(round: number, rounds: number): { text: string; reason: string } {
  return {
    text:
      `Round ${round} of ${rounds} of the release check. Check again, report this round's ` +
      "verdict and record a result for this generation.",
    reason: `round ${round}`,
  };
}

export function roundOf(task: J): number {
  const rounds = (task.spec?.amendments ?? []).flatMap((amendment: J) => {
    const match = ROUND_REASON.exec(String(amendment.reason ?? ""));
    return match ? [Number(match[1])] : [];
  });
  return Math.max(1, ...rounds);
}

function oneLine(text: string): string {
  return String(text).replace(/\s+/g, " ").trim().slice(0, MAX_TITLE);
}

export function quote(text: string): string {
  return String(text)
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

function settingLines(settings: J, prefix = ""): string[] {
  return Object.entries(settings ?? {}).flatMap(([key, value]) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return settingLines(value, `${prefix}${key}.`);
    }
    return [`${prefix}${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`];
  });
}
