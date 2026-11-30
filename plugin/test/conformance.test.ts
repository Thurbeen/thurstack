import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { format } from "prettier";
import { describe, expect, it } from "vitest";
import { manifest } from "../src/manifest.ts";
import { answer } from "../src/plugin.ts";
import type { J } from "../src/protocol.ts";
import {
  manifestRefusals,
  ownStatus,
  planRefusals,
  probeRefusals,
  schemaErrors,
} from "./admission.ts";
import { documentedObjects } from "./documented.ts";
import { NOW } from "./objects.ts";

const root = resolve(import.meta.dirname, "../..");
const kinds: J[] = manifest().kinds;
const fileOf = (kind: string) => kind.replace(/(?<=[a-z])(?=[A-Z])/g, "-").toLowerCase();
const definition = (kind: string) => kinds.find((k) => k.kind === kind);

const stored: J[] = readdirSync(join(import.meta.dirname, "stored")).flatMap((file) =>
  JSON.parse(readFileSync(join(import.meta.dirname, "stored", file), "utf8")),
);

function published(kind: J): J {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: kind.kind,
    description: `A ${kind.kind} of the thurstack Fleet plugin, as fleet apply takes it.`,
    type: "object",
    required: ["apiVersion", "kind", "metadata", "spec"],
    properties: {
      apiVersion: { const: "fleet/v1alpha1" },
      kind: { const: kind.kind },
      metadata: { type: "object", required: ["name"] },
      spec: kind.spec,
      status: kind.status,
    },
  };
}

describe("the manifest against Fleet's rules", () => {
  it("is one Fleet admits", () => {
    expect(manifestRefusals(manifest())).toEqual([]);
  });

  it("refuses unknown spec fields on every kind, as the built-in kinds do", () => {
    expect(kinds.filter((kind) => kind.spec.additionalProperties !== false)).toEqual([]);
  });
});

describe("the published schemas", () => {
  it.each(kinds.map((kind) => [kind.kind, kind]))(
    "schemas/%s is what the manifest answers",
    async (name, kind) => {
      const text = await format(JSON.stringify(published(kind)), {
        parser: "json",
        printWidth: 100,
      });
      await expect(text).toMatchFileSnapshot(join(root, "schemas", `${fileOf(name)}.schema.json`));
    },
  );
});

describe("objects stored by an earlier release", () => {
  it("has some of every kind", () => {
    expect([...new Set(stored.map((object) => object.kind))].sort()).toEqual(
      kinds.map((kind) => kind.kind).sort(),
    );
  });

  it.each(stored.map((object) => [`${object.kind}/${object.metadata.name}`, object]))(
    "%s still reads: its spec and status pass today's schemas",
    (_name, object) => {
      const kind = definition(object.kind);
      expect(schemaErrors(kind.spec, object.spec)).toEqual([]);
      const status = ownStatus(object.status);
      if (Object.keys(status).length) expect(schemaErrors(kind.status, status)).toEqual([]);
    },
  );
});

describe("the examples in docs/plugin", () => {
  it("has one for each kind a person applies", () => {
    expect(
      documentedObjects(kinds.map((kind) => kind.kind))
        .map(({ object }) => object.kind)
        .sort(),
    ).toEqual(["MonitorSource", "ReviewSource", "WorkSource"]);
  });

  it.each(
    documentedObjects(kinds.map((kind) => kind.kind)).map(({ file, object }) => [file, object]),
  )("%s passes the schema", (_file, object) => {
    expect(schemaErrors(definition(object.kind).spec, object.spec)).toEqual([]);
  });
});

async function pass(object: J, answerFor: (probe: J) => J) {
  const observations: J = {};
  const asked: J[][] = [];
  for (let round = 0; round <= 3; round++) {
    const { ok, probes } = await answer("probes", { id: "p", object, observations, now: NOW });
    expect(ok).toBe(true);
    if (!probes.length) break;
    expect(round, "more than three probe rounds").toBeLessThan(3);
    expect(probes.filter((probe: J) => probe.id in observations)).toEqual([]);
    asked.push(probes);
    for (const probe of probes) observations[probe.id] = answerFor(probe);
  }
  const reconciled = await answer("reconcile", { id: "r", object, observations, now: NOW });
  return { asked, reconciled };
}

const worlds: [string, (probe: J) => J][] = [
  ["every answer is Unknown", () => ({ unknown: { why: "Unavailable" } })],
  [
    "the store is empty and the world Unknown",
    (probe) =>
      probe.type === "list"
        ? { known: [] }
        : probe.type === "object"
          ? { known: null }
          : { unknown: { why: "Unavailable" } },
  ],
];
const lives: [string, (object: J) => J][] = [
  ["live", (object) => object],
  [
    "deleting",
    (object) => ({ ...object, metadata: { ...object.metadata, deletionTimestamp: NOW } }),
  ],
  ["new", (object) => ({ ...object, status: {} })],
];

describe("a pass over each stored object", () => {
  const cases = stored.flatMap((object) =>
    worlds.flatMap(([world, answerFor]) =>
      lives.map(([life, at]) => [
        `${object.kind}/${object.metadata.name}, ${life}, when ${world}`,
        at(object),
        answerFor,
      ]),
    ),
  );

  it.each(cases)("%s: Fleet admits the probes and the plan", async (_name, object, answerFor) => {
    const { asked, reconciled } = await pass(object as J, answerFor as (probe: J) => J);
    expect(asked.flatMap(probeRefusals)).toEqual([]);
    expect(reconciled.ok, reconciled.why).toBe(true);
    expect(planRefusals(reconciled.plan, object as J, manifest())).toEqual([]);
  });
});

describe("the restated gate", () => {
  const item = stored.find((object) => object.kind === "WorkItem")!;
  const deleting = { ...item, metadata: { ...item.metadata, deletionTimestamp: NOW } };
  const refused: [string, J, J][] = [
    ["a reserved status field", { status: { phase: "Done", host: {} } }, item],
    ["a status the schema refuses", { status: { phase: "Nope" } }, item],
    ["a field Fleet does not know", { requeue: true }, item],
    ["nine effects", { effects: Array.from({ length: 9 }, (_, n) => effect(`k${n}`)) }, item],
    ["one effect key twice", { effects: [effect("k"), effect("k")] }, item],
    ["removeFinalizer on a live object", { removeFinalizer: true }, item],
    ["delete on a deleting object", { delete: true }, deleting],
    ["a create of a foreign kind", { creates: [created("ChangeRequest", "cr-1")] }, item],
    ["a create named with two dots", { creates: [created("Task", "a..b")] }, item],
    ["a create with a uid", { creates: [created("Task", "t", { uid: "u1" })] }, item],
    ["a patch of a Task's brief", { patches: [patch({ brief: "x" })] }, item],
    ["an amend without ifGeneration", { amends: [{ task: "t", uid: "u", text: "x" }] }, item],
    ["a declare without a change", { declares: [{ task: "t", uid: "u" }] }, item],
    ["a delete of itself", { deletes: [target(item)] }, item],
    ["a notBefore that is no time", { notBefore: -1 }, item],
  ];

  it.each(refused)("refuses %s", (_what, plan, object) => {
    expect(planRefusals(plan, object, manifest())).not.toEqual([]);
  });

  it("admits a plan with every verb in its bounds", () => {
    const plan = {
      status: { phase: "Running" },
      notBefore: NOW,
      creates: [created("Task", "wi-1-build")],
      patches: [patch({ dispatch: true })],
      appends: [{ task: "t", uid: "u", key: "answer-1", text: "x", answers: ["1"] }],
      amends: [{ task: "t", uid: "u", text: "x", reason: "round 2", ifGeneration: 1 }],
      declares: [{ task: "t", uid: "u", changeRequest: "https://forge.test/acme/app/pull/1" }],
      deletes: [{ kind: "Task", name: "t", uid: "u" }],
      effects: [effect("comment/1")],
    };
    expect(planRefusals(plan, item, manifest())).toEqual([]);
    expect(planRefusals({ removeFinalizer: true }, deleting, manifest())).toEqual([]);
  });
});

function effect(key: string): J {
  return { key, request: { op: "comment" } };
}

function created(kind: string, name: string, metadata: J = {}): J {
  return { apiVersion: "fleet/v1alpha1", kind, metadata: { name, ...metadata }, spec: {} };
}

function patch(spec: J): J {
  return { kind: "Task", name: "t", uid: "u", spec };
}

function target(object: J): J {
  return { kind: object.kind, name: object.metadata.name, uid: object.metadata.uid };
}
