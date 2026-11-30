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
