export type J = any;

export type Unknown = { why: string; retryAfterMs?: number };
export type Observation<T> = { known: T } | { unknown: Unknown };

export type Read<T> = { ok: true; value: T } | { ok: false; why: string };

export function read<T = J>(observation: J): Read<T> {
  if (observation && "known" in observation) return { ok: true, value: observation.known };
  return { ok: false, why: String(observation?.unknown?.why ?? "not observed") };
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
