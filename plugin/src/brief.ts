import type { ReviewSettings } from "./source-spec.ts";

export const REVIEW_PREAMBLE = "Use the thurstack skill. Skill: review.";
const HEAD_REASON = "head ";

export function reviewBrief(url: string, head: string, review: ReviewSettings): string {
  const settings = [
    "review.mode: task",
    `review.post: ${review.post}`,
    ...(review.engine ? [`review.engine: ${review.engine}`] : []),
    ...(review.approveAt ? [`review.approveAt: ${review.approveAt}`] : []),
  ];
  return [
    REVIEW_PREAMBLE,
    "",
    `Review the change ${url} at head ${head}. Each new push arrives as an amendment that names`,
    "the new head.",
    "",
    "Settings:",
    "",
    ...settings.map((line) => `- ${line}`),
    "",
    "Record a result for each generation with the outputs verdict, confidence and findings.",
    ...(review.guidance ? ["", "Repository guidance from the operator:", "", review.guidance] : []),
  ].join("\n");
}

export function headAmendment(head: string): { text: string; reason: string } {
  return {
    text:
      `The change's head moved to ${head}. Review what the push added since the head you last ` +
      "reviewed, recheck the open findings against it, and record a result for this generation.",
    reason: `${HEAD_REASON}${head}`,
  };
}

export function headOfAmendment(reason: unknown): string | null {
  const text = String(reason ?? "");
  return text.startsWith(HEAD_REASON) ? text.slice(HEAD_REASON.length) : null;
}

export const REVIEW_OUTPUTS = {
  verdict: { type: "string", required: true },
  confidence: { type: "number", required: true },
  findings: { type: "array", required: false },
};
