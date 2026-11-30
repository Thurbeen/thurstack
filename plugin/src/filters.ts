import type { OpenChange } from "./ports/forge-listing.ts";
import type { Filters, Repository } from "./source-spec.ts";

export type Exclusion = "draft" | "bot" | "worker" | "author" | "label" | "branch" | "reviewer";

export function exclusion(
  change: OpenChange,
  filters: Filters,
  repository: Repository,
): Exclusion | null {
  const same = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase();
  if (change.draft && !filters.drafts) return "draft";
  if (change.bot && !filters.bots) return "bot";
  if (change.workerMark && !filters.workerChanges) return "worker";
  if (filters.authors.exclude.some(same(change.author))) return "author";
  if (filters.authors.only && !filters.authors.only.some(same(change.author))) return "author";
  if (filters.labels.require.some((label) => !change.labels.includes(label))) return "label";
  if (filters.labels.exclude.some((label) => change.labels.includes(label))) return "label";
  if (repository.targetBranches && !repository.targetBranches.includes(change.base)) {
    return "branch";
  }
  const reviewer = filters.requestedReviewer;
  if (reviewer && !change.requestedReviewers.some(same(reviewer))) return "reviewer";
  return null;
}
