import type { AdapterRef, Env, Outcome } from "./outcome.ts";

export type PagingRef = AdapterRef & { target: string };

export type PageRequest = { key: string; severity: string; title: string; text: string };

export type Paging = {
  page(ref: PagingRef, page: PageRequest, env: Env): Promise<Outcome>;
};
