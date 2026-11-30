import type { ItemSourceKind } from "./names.ts";
import type { AdapterRef } from "./ports/outcome.ts";
import type { PagingRef } from "./ports/paging.ts";
import type { TrackerRef } from "./ports/tracker.ts";
import type { J } from "./protocol.ts";

export const DEFAULT_MAX_ACTIVE = 3;
export const DEFAULT_SOAK_MS = 3_600_000;
export const DEFAULT_ROUNDS = 3;
export const DEFAULT_ROLLOUT_POLL_MS = 300_000;
export const DEFAULT_PAGE_SEVERITIES = ["critical", "high"];

export type Placement = { taskConfig?: string; host?: string };

export type ItemSource = {
  kind: ItemSourceKind;
  name: string;
  tracker?: TrackerRef;
  paging?: PagingRef & { severities: string[] };
  platform?: AdapterRef;
  release: { environments: string[]; soakMs: number; rounds: number; pollMs: number };
  tasks: Record<string, Placement>;
  settings: J;
  readyPolicy?: string | null;
  maxActive: number;
  route?: string;
};

export function itemSource(object: J): ItemSource {
  const spec = object.spec ?? {};
  const release = spec.release ?? {};
  return {
    kind: object.kind,
    name: object.metadata.name,
    ...(spec.tracker ? { tracker: spec.tracker } : {}),
    ...(spec.paging
      ? { paging: { severities: DEFAULT_PAGE_SEVERITIES, ...spec.paging } }
      : {}),
    ...(release.platform || spec.platform ? { platform: release.platform ?? spec.platform } : {}),
    release: {
      environments: release.environments ?? [],
      soakMs: release.soakMs ?? DEFAULT_SOAK_MS,
      rounds: release.rounds ?? DEFAULT_ROUNDS,
      pollMs: release.pollMs ?? DEFAULT_ROLLOUT_POLL_MS,
    },
    tasks: spec.tasks ?? {},
    settings: spec.settings ?? {},
    ...(spec.ready && "policy" in spec.ready ? { readyPolicy: spec.ready.policy } : {}),
    maxActive: spec.capacity?.maxActive ?? DEFAULT_MAX_ACTIVE,
    ...(spec.route ? { route: spec.route } : {}),
  };
}

export function placement(source: ItemSource, stage: string): Placement {
  return { ...source.tasks.default, ...source.tasks[stage] };
}
