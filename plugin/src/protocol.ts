export type J = any;

export type Unknown = { why: string; retryAfterMs?: number };
export type Observation<T> = { known: T } | { unknown: Unknown };

export type Read<T> = { ok: true; value: T } | { ok: false; why: string };

export function read<T = J>(observation: J): Read<T> {
  if (observation && "known" in observation) return { ok: true, value: observation.known };
  return { ok: false, why: String(observation?.unknown?.why ?? "not observed") };
}

export function whyUnread(...answers: (Read<unknown> | null)[]): string {
  return answers.flatMap((answer) => (answer && !answer.ok ? [answer.why] : []))[0] ?? "";
}

export function isDeleting(object: J): boolean {
  return object?.metadata?.deletionTimestamp != null;
}

export type Condition = {
  type: string;
  status: "True" | "False";
  reason: string;
  message: string;
  lastTransitionTime: number;
};

export function condition(
  previous: Condition[] | undefined,
  type: string,
  holds: boolean,
  reason: string,
  message: string,
  now: number,
): Condition {
  const status = holds ? "True" : "False";
  const old = previous?.find((c) => c.type === type);
  const lastTransitionTime = old && old.status === status ? old.lastTransitionTime : now;
  return { type, status, reason, message, lastTransitionTime };
}

export type Trouble = { reason: string; message: string };

export function needsAttention(
  previous: Condition[] | undefined,
  troubles: (Trouble | null | false | undefined)[],
  now: number,
): Condition {
  const first = troubles.find((trouble): trouble is Trouble => !!trouble);
  return condition(
    previous,
    "NeedsAttention",
    !!first,
    first?.reason ?? "None",
    first?.message ?? "",
    now,
  );
}

export function withConditions(previous: Condition[] | undefined, updated: Condition[]) {
  const types = new Set(updated.map((c) => c.type));
  return [...updated, ...(previous ?? []).filter((c) => !types.has(c.type))];
}

export function refusedVerb(object: J): Trouble | null {
  const errors: string[] = (object?.status?.host?.verbs ?? []).flatMap((verb: J) =>
    typeof verb?.error === "string" ? [verb.error] : [],
  );
  if (!errors.length) return null;
  const more = errors.length > 1 ? ` (and ${errors.length - 1} more)` : "";
  return { reason: "VerbRefused", message: `${errors[0]}${more}` };
}

const HOST_FIELDS = ["notBefore", "effects", "host"];

export function unreadStatus(object: J, firstPhase: string, why: string, now: number): J {
  const own = Object.fromEntries(
    Object.entries<J>(object.status ?? {}).filter(([field]) => !HOST_FIELDS.includes(field)),
  );
  return {
    phase: firstPhase,
    ...own,
    conditions: withConditions(own.conditions, [
      needsAttention(own.conditions, [{ reason: "StoreUnknown", message: why }], now),
    ]),
  };
}
