import { createHash } from "node:crypto";

export const PLUGIN = "thurstack";
export const FROM_PLUGIN = `plugin/${PLUGIN}`;
export const LABEL_SOURCE = "thurstack.dev/source";
export const LABEL_REVIEW = "thurstack.dev/review";
export const LABEL_REVIEW_SOURCE = "thurstack.dev/review-source";
export const ROUTE_LABEL = "gateway.fleet.dev/route";

const SLUG_LENGTH = 40;

export function changeKey(project: string, number: number | string): string {
  return `${project}#${number}`;
}

export function reviewName(host: string, project: string, number: number): string {
  const slug = project
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, SLUG_LENGTH)
    .replace(/^-+|-+$/g, "");
  const where = createHash("sha256").update(`${host}/${project}`).digest("hex").slice(0, 8);
  return `review-${slug}-${number}-${where}`;
}

export const LABEL_WORKITEM = "thurstack.dev/workitem";
export const LABEL_STAGE = "thurstack.dev/stage";
export const LABEL_PLAYBOOK = "thurstack.dev/playbook";
export const LABEL_PARENT = "thurstack.dev/parent";
export const LABEL_WORK_SOURCE = "thurstack.dev/work-source";
export const LABEL_MONITOR_SOURCE = "thurstack.dev/monitor-source";

export type ItemSourceKind = "WorkSource" | "MonitorSource";

export function sourceLabel(kind: ItemSourceKind): string {
  return kind === "WorkSource" ? LABEL_WORK_SOURCE : LABEL_MONITOR_SOURCE;
}

export function slug(text: string, length = SLUG_LENGTH): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, length)
    .replace(/^-+|-+$/g, "");
}

export function shortHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 8);
}
