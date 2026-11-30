import { LABEL_WORK_SOURCE, shortHash, slug } from "./names.ts";
import type { Ticket } from "./ports/tracker.ts";
import {
  condition,
  isDeleting,
  needsAttention,
  read,
  refusedVerb,
  withConditions,
  type Condition,
  type J,
  type Trouble,
} from "./protocol.ts";

export const DEFAULT_POLL_MS = 300_000;
const MORE_TO_CREATE_MS = 5_000;
const MAX_CREATES = 20;
const MAX_INPUT = 16_000;
const SKILL_PREFIX = "skill:";

type TicketEntry = { url: string; type?: string | null; item?: string; excluded?: string };

export function itemName(source: string, key: string): string {
  return `wi-${slug(key)}-${shortHash(`${source}/${key}`)}`;
}

export function probes(req: J): J[] {
  const me = req.object;
  const observations = req.observations ?? {};
  if (!("items" in observations)) {
    return [
      {
        id: "items",
        type: "list",
        kind: "WorkItem",
        labels: { [LABEL_WORK_SOURCE]: me.metadata.name },
      },
    ];
  }
  const now = Number(req.now);
  const pollMs = me.spec.pollMs ?? DEFAULT_POLL_MS;
  const lastTry = Math.max(me.status?.listedAt ?? 0, me.status?.unknown?.at ?? 0);
  const due = me.status?.morePending || now - lastTry >= pollMs;
  if ("tickets" in observations || !due) return [];
  return [
    {
      id: "tickets",
      type: "plugin",
      request: {
        op: "listTickets",
        tracker: me.spec.tracker,
        labels: me.spec.intake?.labels ?? [],
      },
    },
  ];
}

export function reconcile(req: J): J {
  const me = req.object;
  const observations = req.observations ?? {};
  const now = Number(req.now);
  const name = me.metadata.name;
  const old = me.status ?? {};
  const pollMs = me.spec.pollMs ?? DEFAULT_POLL_MS;
  const items = read<J[]>(observations.items);
  const status: J = {
    phase: "Listing",
    observedGeneration: me.metadata.generation,
    tickets: old.tickets ?? {},
    ...(old.listedAt ? { listedAt: old.listedAt } : {}),
    ...(old.unknown ? { unknown: old.unknown } : {}),
    ...(old.morePending ? { morePending: true } : {}),
    ...(old.emptyBefore ? { emptyBefore: true } : {}),
    conditions: old.conditions ?? [],
  };
  const plan: J = { status, notBefore: now + pollMs };
  const conclude = (listed?: Condition) => {
    status.conditions = withConditions(old.conditions, [
      ...(listed ? [listed] : []),
      needsAttention(
        old.conditions,
        [
          !items.ok && { reason: "StoreUnknown", message: items.why },
          status.emptyBefore && EMPTY_LISTING,
          noPlaybook(me.spec),
          refusedVerb(me),
        ],
        now,
      ),
    ]);
    return plan;
  };
  if (!items.ok) {
    return conclude(condition(old.conditions, "Listed", false, "StoreUnknown", items.why, now));
  }
  if (!observations.tickets) return conclude();
  const listing = read<{ tickets: Ticket[] }>(observations.tickets);
  if (!listing.ok) {
    status.unknown = { why: listing.why, at: now };
    return conclude(condition(old.conditions, "Listed", false, "TrackerUnknown", listing.why, now));
  }

  const roots = items.value.filter((item) => !item.spec?.parent);
  const existing = new Set(roots.map((item) => item.metadata.name));
  const tickets: Record<string, TicketEntry> = {};
  const creates: J[] = [];
  for (const ticket of listing.value.tickets) {
    const playbook = playbookFor(me.spec, ticket);
    const entry: TicketEntry = { url: ticket.url, type: ticket.type };
    if (!playbook) {
      tickets[ticket.key] = { ...entry, excluded: "type" };
      continue;
    }
    const item = itemName(name, ticket.key);
    tickets[ticket.key] = { ...entry, item };
    if (!existing.has(item)) creates.push(newItem(me, ticket, playbook, item));
  }
  const listedItems = new Set(Object.values(tickets).map((t) => t.item));
  const live = roots.filter((item) => !isDeleting(item));
  const empty = listing.value.tickets.length === 0 && live.length > 0;
  const emptied = empty && !old.emptyBefore;
  const deletes = emptied
    ? []
    : live
        .filter((item) => !listedItems.has(item.metadata.name))
        .map((item) => ({ kind: "WorkItem", name: item.metadata.name, uid: item.metadata.uid }));

  status.tickets = emptied ? (old.tickets ?? {}) : tickets;
  status.listedAt = now;
  delete status.unknown;
  delete status.morePending;
  if (creates.length > MAX_CREATES) status.morePending = true;
  if (emptied) status.emptyBefore = true;
  else delete status.emptyBefore;
  if (creates.length) plan.creates = creates.slice(0, MAX_CREATES);
  if (creates.length > MAX_CREATES) plan.notBefore = now + MORE_TO_CREATE_MS;
  if (deletes.length) plan.deletes = deletes;
  return conclude(
    condition(
      old.conditions,
      "Listed",
      true,
      "Complete",
      `${Object.keys(tickets).length} tickets`,
      now,
    ),
  );
}

const EMPTY_LISTING: Trouble = {
  reason: "EmptyListing",
  message: "the tracker listed no ticket; a second empty listing retires the WorkItems",
};

function noPlaybook(spec: J): Trouble | null {
  if (Object.keys(spec.playbooks ?? {}).length) return null;
  return { reason: "InvalidSpec", message: "playbooks is empty, so every ticket is excluded" };
}

function playbookFor(spec: J, ticket: Ticket): string | null {
  const types: string[] | undefined = spec.intake?.types;
  if (types && !types.includes(String(ticket.type))) return null;
  const playbooks = spec.playbooks ?? {};
  return (ticket.type && playbooks[ticket.type]) || playbooks.default || null;
}

function newItem(me: J, ticket: Ticket, playbook: string, name: string): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "WorkItem",
    metadata: { name, labels: { [LABEL_WORK_SOURCE]: me.metadata.name } },
    spec: {
      source: { kind: "WorkSource", name: me.metadata.name },
      ...(playbook.startsWith(SKILL_PREFIX)
        ? { skill: playbook.slice(SKILL_PREFIX.length) }
        : { playbook }),
      input: { title: ticket.title, text: ticket.body.slice(0, MAX_INPUT), url: ticket.url },
      ticket: { key: ticket.key, url: ticket.url },
      workspace: me.spec.workspace,
      depth: 0,
    },
  };
}
