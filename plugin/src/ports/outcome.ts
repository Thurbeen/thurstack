import type { J } from "../protocol.ts";

export type Outcome = { done: J } | { failed: { why: string } } | { unknown: { why: string } };

export type Env = Record<string, string | undefined>;

export type AdapterRef = { adapter: string; apiUrl?: string; tokenEnv?: string };
