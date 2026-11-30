import type { Observation } from "../protocol.ts";

export type OpenChange = {
  number: number;
  url: string;
  head: string;
  base: string;
  draft: boolean;
  author: string;
  bot: boolean;
  deleted?: boolean;
  headAt?: number | null;
  labels: string[];
  requestedReviewers: string[];
  workerMark: string | null;
};

export type ForgeRef = {
  listing: string;
  host: string;
  apiUrl?: string;
  tokenEnv?: string;
  login?: string;
};

export type Env = Record<string, string | undefined>;

export type Listing = Observation<{ changes: OpenChange[] }>;

export type ForgeListing = {
  listOpenChanges(forge: ForgeRef, project: string, env: Env): Promise<Listing>;
  whoami(forge: ForgeRef, env: Env): Promise<Observation<{ login: string }>>;
  readHeadDate(
    forge: ForgeRef,
    project: string,
    head: string,
    env: Env,
  ): Promise<Observation<{ headAt: number }>>;
};

const WORKER_MARK = /<!--\s*fleet:worker\s+(\S+)\s*-->/g;

export function workerMark(description: string | null | undefined): string | null {
  const marks = [...String(description ?? "").matchAll(WORKER_MARK)];
  return marks.at(-1)?.[1] ?? null;
}

export function sameLogin(a: string, b: string): boolean {
  const bare = (login: string) => login.toLowerCase().replace(/\[bot\]$/, "");
  return bare(a) === bare(b);
}
