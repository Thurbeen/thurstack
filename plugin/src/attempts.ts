import type { J } from "./protocol.ts";

export const MAX_ATTEMPTS = 3;

const ATTEMPT = /^retry\/(\d+)\/(.*)$/;

export function attemptKey(key: string, attempt: number): string {
  return attempt === 1 ? key : `retry/${attempt}/${key}`;
}

function outcomeOf(entry: J): J {
  return entry?.receipt?.outcome ?? {};
}

export function nextAttempt(key: string, effects: J, sent: Iterable<string>): string | null {
  const planned = new Set(sent);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const candidate = attemptKey(key, attempt);
    const entry = effects?.[candidate];
    if (!entry) return planned.has(candidate) ? null : candidate;
    if (!("failed" in outcomeOf(entry))) return null;
  }
  return null;
}

export function deliveredAt(effects: J, key: string): number | null {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const receipt = effects?.[attemptKey(key, attempt)]?.receipt;
    if (receipt?.outcome?.done) return Number(receipt.at ?? 0);
  }
  return null;
}

export type LostWrite = { key: string; why: string };

export function lostWrites(effects: J): LostWrite[] {
  const last = new Map<string, { attempt: number; entry: J }>();
  for (const [journaled, entry] of Object.entries<J>(effects ?? {})) {
    const match = ATTEMPT.exec(journaled);
    const key = match ? match[2]! : journaled;
    const attempt = match ? Number(match[1]) : 1;
    if (attempt >= (last.get(key)?.attempt ?? 0)) last.set(key, { attempt, entry });
  }
  return [...last].flatMap(([key, { attempt, entry }]) => {
    const outcome = outcomeOf(entry);
    const gaveUp = "failed" in outcome && attempt >= MAX_ATTEMPTS;
    if (!gaveUp && !("unknown" in outcome)) return [];
    return [{ key, why: String((outcome.failed ?? outcome.unknown)?.why ?? "no reason given") }];
  });
}
