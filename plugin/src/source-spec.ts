import type { ForgeRef } from "./ports/forge-listing.ts";
import type { J } from "./protocol.ts";

export const DEFAULT_POLL_MS = 300_000;
export const DEFAULT_MAX_ACTIVE = 3;

export type Repository = { project: string; url: string; targetBranches?: string[] };

export type Filters = {
  drafts: boolean;
  bots: boolean;
  workerChanges: boolean;
  requestedReviewer?: string;
  authors: { exclude: string[]; only?: string[] };
  labels: { require: string[]; exclude: string[] };
};

export type ReviewSettings = { post: boolean; engine?: string; approveAt?: number };

export type SourceSpec = {
  forge: ForgeRef;
  repositories: Repository[];
  filters: Filters;
  review: ReviewSettings;
  taskConfig?: string;
  capacity: { maxActive: number };
  route?: string;
  pollMs: number;
};

export function repeatedProjects(raw: J): string[] {
  const projects: string[] = (raw?.repositories ?? []).map((repo: Repository) => repo.project);
  return [...new Set(projects.filter((project, at) => projects.indexOf(project) < at))];
}

function firstOfEachProject(repositories: Repository[]): Repository[] {
  return repositories.filter(
    (repo, at) => repositories.findIndex((other) => other.project === repo.project) === at,
  );
}

export function sourceSpec(raw: J): SourceSpec {
  const filters = raw?.filters ?? {};
  return {
    forge: raw.forge,
    repositories: firstOfEachProject(raw.repositories ?? []),
    filters: {
      drafts: filters.drafts ?? false,
      bots: filters.bots ?? false,
      workerChanges: filters.workerChanges ?? false,
      requestedReviewer: filters.requestedReviewer,
      authors: { exclude: filters.authors?.exclude ?? [], only: filters.authors?.only },
      labels: { require: filters.labels?.require ?? [], exclude: filters.labels?.exclude ?? [] },
    },
    review: { post: true, ...raw?.review },
    taskConfig: raw?.taskConfig,
    capacity: { maxActive: raw?.capacity?.maxActive ?? DEFAULT_MAX_ACTIVE },
    route: raw?.route,
    pollMs: raw?.pollMs ?? DEFAULT_POLL_MS,
  };
}
