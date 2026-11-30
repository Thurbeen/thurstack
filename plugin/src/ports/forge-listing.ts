import type { Observation } from "../protocol.ts";

export type OpenChange = {
  number: number;
  url: string;
  head: string;
  base: string;
  draft: boolean;
  author: string;
  bot: boolean;
  labels: string[];
  requestedReviewers: string[];
  workerMark: string | null;
};

export type ForgeRef = {
  listing: string;
  host: string;
  apiUrl?: string;
  tokenEnv?: string;
};

export type Env = Record<string, string | undefined>;

export type Listing = Observation<{ changes: OpenChange[] }>;

export type ListOpenChanges = (forge: ForgeRef, project: string, env: Env) => Promise<Listing>;

const WORKER_MARK = /<!--\s*fleet:worker\s+(\S+)\s*-->/g;

export function workerMark(description: string | null | undefined): string | null {
  const marks = [...String(description ?? "").matchAll(WORKER_MARK)];
  return marks.at(-1)?.[1] ?? null;
}
