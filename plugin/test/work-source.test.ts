import { describe, expect, it } from "vitest";
import type { J } from "../src/protocol.ts";
import { itemName, probes, reconcile } from "../src/work-source.ts";
import { NOW, request } from "./objects.ts";
import { workItem, workSource } from "./work-objects.ts";

const ticket = (n: number, fields: J = {}) => ({
  key: `acme/app#${n}`,
  url: `https://tracker.test/acme/app/${n}`,
  title: `Ticket ${n}`,
  body: `Body ${n}`,
  type: "feature",
  labels: ["thurstack"],
  ...fields,
});
const listed = (tickets: J[]) => ({ known: { tickets } });
const seen = (items: J[], more: J = {}) => ({ items: { known: items }, ...more });

describe("WorkSource probes", () => {
  it("reads its WorkItems, then lists the tickets when due", () => {
    expect(probes(request(workSource()))).toEqual([
      {
        id: "items",
        type: "list",
        kind: "WorkItem",
        labels: { "thurstack.dev/work-source": "app" },
      },
    ]);
    expect(probes(request(workSource(), seen([])))).toEqual([
      {
        id: "tickets",
        type: "plugin",
        request: {
          op: "listTickets",
          tracker: { adapter: "fake", project: "acme/app" },
          labels: ["thurstack"],
        },
      },
    ]);
    const fresh = workSource({}, { listedAt: NOW - 1000 });
    expect(probes(request(fresh, seen([])))).toEqual([]);
  });
});

describe("WorkSource reconcile", () => {
  it("creates one WorkItem per matching ticket, with the playbook its type maps to", () => {
    const source = workSource({ intake: { labels: ["thurstack"], types: ["feature", "bug"] } });
    const plan = reconcile(
      request(
        source,
        seen([], {
          tickets: listed([ticket(1), ticket(2, { type: "bug" }), ticket(3, { type: "chore" })]),
        }),
      ),
    );
    expect(plan.creates.map((c: J) => [c.metadata.name, c.spec.playbook])).toEqual([
      [itemName("app", "acme/app#1"), "feature"],
      [itemName("app", "acme/app#2"), "bugfix"],
    ]);
    expect(plan.creates[0]).toEqual({
      apiVersion: "fleet/v1alpha1",
      kind: "WorkItem",
      metadata: {
        name: itemName("app", "acme/app#1"),
        labels: { "thurstack.dev/work-source": "app" },
      },
      spec: {
        source: { kind: "WorkSource", name: "app" },
        playbook: "feature",
        input: { title: "Ticket 1", text: "Body 1", url: "https://tracker.test/acme/app/1" },
        ticket: { key: "acme/app#1", url: "https://tracker.test/acme/app/1" },
        workspace: ["git+https://forge.test/acme/app.git#main"],
        depth: 0,
      },
    });
    expect(plan.status.tickets["acme/app#3"]).toMatchObject({ excluded: "type" });
    expect(plan.status.listedAt).toBe(NOW);
    expect(itemName("app", "acme/app#1")).toMatch(/^wi-acme-app-1-[0-9a-f]{8}$/);
  });

  it("creates nothing twice and retires the WorkItem of a ticket that left the intake", () => {
    const name = itemName("app", "acme/app#1");
    const mine = workItem({}, {}, { name, uid: "uid-1" });
    const child = workItem({ parent: name }, {}, { name: `${name}-release`, uid: "uid-c" });
    const kept = reconcile(
      request(workSource(), seen([mine, child], { tickets: listed([ticket(1)]) })),
    );
    expect(kept.creates).toBeUndefined();
    expect(kept.deletes).toBeUndefined();

    const gone = reconcile(
      request(workSource(), seen([mine, child], { tickets: listed([ticket(2)]) })),
    );
    expect(gone.deletes).toEqual([{ kind: "WorkItem", name, uid: "uid-1" }]);
  });

  it("keeps what it knew and retires nothing while the tracker is Unknown", () => {
    const name = itemName("app", "acme/app#1");
    const mine = workItem({}, {}, { name });
    const old = { tickets: { "acme/app#1": { url: "u", item: name } }, listedAt: NOW - 10 };
    const plan = reconcile(
      request(workSource({}, old), seen([mine], { tickets: { unknown: { why: "Throttled" } } })),
    );
    expect(plan.deletes).toBeUndefined();
    expect(plan.status.tickets).toEqual(old.tickets);
    expect(plan.status.conditions).toContainEqual(
      expect.objectContaining({ type: "Listed", status: "False", message: "Throttled" }),
    );
  });

  it("creates at most 20 WorkItems a pass and comes back soon for the rest", () => {
    const many = Array.from({ length: 25 }, (_, i) => ticket(i + 1));
    const plan = reconcile(request(workSource(), seen([], { tickets: listed(many) })));
    expect(plan.creates).toHaveLength(20);
    expect(plan.notBefore).toBe(NOW + 5_000);
  });
});

describe("WorkSource for one skill", () => {
  it("maps a ticket type to a skill that runs alone", () => {
    const source = workSource({ playbooks: { default: "feature", spike: "skill:figure-it-out" } });
    const plan = reconcile(
      request(source, seen([], { tickets: listed([ticket(1, { type: "spike" })]) })),
    );
    expect(plan.creates[0].spec).toMatchObject({ skill: "figure-it-out" });
    expect(plan.creates[0].spec.playbook).toBeUndefined();
  });
});

describe("WorkSource safety", () => {
  it("retires nothing on an empty listing while it has WorkItems", () => {
    const name = itemName("app", "acme/app#1");
    const plan = reconcile(
      request(workSource(), seen([workItem({}, {}, { name })], { tickets: listed([]) })),
    );
    expect(plan.deletes).toBeUndefined();
    expect(plan.status.conditions).toContainEqual(
      expect.objectContaining({ type: "NeedsAttention", status: "True", reason: "EmptyListing" }),
    );
  });

  it("lists again soon while tickets wait to be created", () => {
    const many = Array.from({ length: 25 }, (_, i) => ticket(i + 1));
    const plan = reconcile(request(workSource(), seen([], { tickets: listed(many) })));
    expect(probes(request(workSource({}, plan.status), seen([])))).toHaveLength(1);
  });
});

describe("WorkSource after the last ticket closes", () => {
  it("retires on the second empty listing in a row", () => {
    const name = itemName("app", "acme/app#1");
    const items = [workItem({}, {}, { name, uid: "uid-1" })];
    const first = reconcile(request(workSource(), seen(items, { tickets: listed([]) })));
    const second = reconcile(
      request(workSource({}, first.status), seen(items, { tickets: listed([]) })),
    );
    expect(second.deletes).toEqual([{ kind: "WorkItem", name, uid: "uid-1" }]);
  });

  it("keeps listing soon after an Unknown pass while tickets wait", () => {
    const plan = reconcile(
      request(
        workSource({}, { morePending: true }),
        seen([], { tickets: { unknown: { why: "x" } } }),
      ),
    );
    expect(plan.status.morePending).toBe(true);
  });
});

describe("WorkSource conditions", () => {
  const types = (plan: J) => plan.status.conditions.map((c: J) => c.type).sort();

  it("writes Listed and NeedsAttention on every path", () => {
    const unknownStore = reconcile(request(workSource(), { items: { unknown: { why: "x" } } }));
    const unknownTracker = reconcile(
      request(workSource(), seen([], { tickets: { unknown: { why: "x" } } })),
    );
    const complete = reconcile(request(workSource(), seen([], { tickets: listed([]) })));
    expect(types(unknownStore)).toEqual(["Listed", "NeedsAttention"]);
    expect(types(unknownTracker)).toEqual(["Listed", "NeedsAttention"]);
    expect(types(complete)).toEqual(["Listed", "NeedsAttention"]);
  });

  it("remembers the first empty listing across a pass that does not list", () => {
    const name = itemName("app", "acme/app#1");
    const items = [workItem({}, {}, { name, uid: "uid-1" })];
    const first = reconcile(request(workSource(), seen(items, { tickets: listed([]) })));
    const quiet = reconcile(request(workSource({}, first.status), seen(items)));
    expect(quiet.status.conditions).toContainEqual(
      expect.objectContaining({ type: "NeedsAttention", status: "True", reason: "EmptyListing" }),
    );
    const second = reconcile(
      request(workSource({}, quiet.status), seen(items, { tickets: listed([]) })),
    );
    expect(second.deletes).toEqual([{ kind: "WorkItem", name, uid: "uid-1" }]);
    expect(second.status.emptyBefore).toBeUndefined();
  });

  it("raises InvalidSpec when no playbook is mapped", () => {
    const plan = reconcile(
      request(workSource({ playbooks: {} }), seen([], { tickets: listed([ticket(1)]) })),
    );
    expect(plan.creates).toBeUndefined();
    expect(plan.status.conditions).toContainEqual(
      expect.objectContaining({
        type: "NeedsAttention",
        status: "True",
        reason: "InvalidSpec",
        message: "playbooks is empty, so every ticket is excluded",
      }),
    );
  });
});
