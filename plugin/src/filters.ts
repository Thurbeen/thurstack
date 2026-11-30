import { sameLogin, type OpenChange } from "./ports/forge-listing.ts";
import type { Filters, Repository } from "./source-spec.ts";

const DAY_MS = 86_400_000;

export type Exclusion =
  | "draft"
  | "bot"
  | "deleted"
  | "worker"
  | "account"
  | "own"
  | "head-date"
  | "stale"
  | "author"
  | "label"
  | "branch"
  | "reviewer";

export type Account = { login: string } | "unknown" | "none";

export type Moment = { account: Account; now: number };

export function exclusion(
  change: OpenChange,
  filters: Filters,
  repository: Repository,
  moment: Moment,
): Exclusion | null {
  const same = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase();
  if (change.draft && !filters.drafts) return "draft";
  if (change.bot && !filters.bots) return "bot";
  if (change.deleted && !filters.deletedAuthors) return "deleted";
  if (change.workerMark && !filters.workerChanges) return "worker";
  if (!filters.ownChanges) {
    if (moment.account === "unknown") return "account";
    if (moment.account !== "none" && sameLogin(change.author, moment.account.login)) return "own";
  }
  if (filters.staleAfterDays) {
    if (!change.headAt) return "head-date";
    if (moment.now - change.headAt > filters.staleAfterDays * DAY_MS) return "stale";
  }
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
