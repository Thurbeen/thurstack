import { Ajv2020 } from "ajv/dist/2020.js";
import type { J } from "../src/protocol.ts";

export const RESERVED_STATUS = ["notBefore", "effects", "host"];
export const BUILT_IN_KINDS = [
  "Task",
  "TaskConfig",
  "EnvProvider",
  "ChangeRequest",
  "Conversation",
  "Listener",
  "CronTask",
  "Board",
];

const PLAN_FIELDS = [
  "status",
  "notBefore",
  "creates",
  "patches",
  "appends",
  "amends",
  "declares",
  "deletes",
  "effects",
  "delete",
  "removeFinalizer",
];
const KIND_FIELDS = ["kind", "pollMs", "finalizer", "immutableSpec", "spec", "status"];
const MAX_STATUS_BYTES = 256 * 1024;
const MAX_KEY = 512;

const ajv = new Ajv2020({ allErrors: true, strict: false });

export function schemaErrors(schema: J, value: J): string[] {
  const validate = ajv.compile(schema);
  return validate(value)
    ? []
    : (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message}`);
}

export function ownStatus(status: J): J {
  return Object.fromEntries(
    Object.entries(status ?? {}).filter(([field]) => !RESERVED_STATUS.includes(field)),
  );
}

export function manifestRefusals(manifest: J): string[] {
  const refusals: string[] = [];
  const taken = new Set(BUILT_IN_KINDS.flatMap(aliases));
  if (manifest.protocol !== 1) refusals.push("protocol is not 1");
  if (Object.keys(manifest).sort().join() !== "kinds,name,protocol") refusals.push("fields");
  for (const kind of manifest.kinds) {
    const name: string = kind.kind;
    if (Object.keys(kind).some((field) => !KIND_FIELDS.includes(field))) {
      refusals.push(`${name}: a field Fleet does not know`);
    }
    if (!/^[A-Z][A-Za-z0-9]{0,63}$/.test(name)) refusals.push(`${name}: not a kind name`);
    if (!(kind.pollMs >= 1000)) refusals.push(`${name}: pollMs under 1000`);
    if (aliases(name).some((alias) => taken.has(alias))) refusals.push(`${name}: name taken`);
    aliases(name).forEach((alias) => taken.add(alias));
  }
  return refusals;
}

function aliases(kind: string): string[] {
  return [kind.toLowerCase(), `${kind.toLowerCase()}s`];
}

export function probeRefusals(probes: J[]): string[] {
  const refusals: string[] = [];
  const ids = probes.map((probe) => probe.id);
  if (probes.length > 200) refusals.push("more than 200 probes");
  if (ids.some((id) => typeof id !== "string" || !id)) refusals.push("an empty probe id");
  if (new Set(ids).size !== ids.length) refusals.push("a duplicate probe id");
  for (const probe of probes) {
    const fields = Object.keys(probe).sort().join();
    const shape: Record<string, string[]> = {
      object: ["id,kind,name,type"],
      list: ["id,kind,labels,type", "id,kind,type"],
      plugin: ["id,request,type"],
    };
    if (!shape[probe.type]?.includes(fields))
      refusals.push(`${probe.id}: ${probe.type} {${fields}}`);
  }
  return refusals;
}

export function planRefusals(plan: J, object: J, manifest: J): string[] {
  const refusals: string[] = [];
  const own = (kind: string) => manifest.kinds.some((k: J) => k.kind === kind);
  const definition = manifest.kinds.find((k: J) => k.kind === object.kind);
  const count = (verb: string) => (plan[verb] ?? []).length;
  const deleting = object.metadata.deletionTimestamp != null;

  for (const field of Object.keys(plan)) {
    if (!PLAN_FIELDS.includes(field)) refusals.push(`unknown plan field ${field}`);
  }
  if (plan.status !== undefined) {
    if (RESERVED_STATUS.some((field) => field in plan.status)) refusals.push("reserved status");
    if (JSON.stringify(plan.status).length > MAX_STATUS_BYTES) refusals.push("oversized status");
    refusals.push(...schemaErrors(definition.status, plan.status).map((e) => `status${e}`));
  }
  if (count("creates") > 20 || count("effects") > 8 || count("amends") > 8) {
    refusals.push("too many creates, effects or amends");
  }
  if (["patches", "appends", "amends", "declares", "deletes"].map(count).reduce(sum) > 200) {
    refusals.push("too many verbs");
  }
  if (plan.removeFinalizer && !deleting) refusals.push("removeFinalizer on a live object");
  if (plan.delete && deleting) refusals.push("delete on a deleting object");

  const keys = (plan.effects ?? []).map((effect: J) => effect.key);
  if (keys.some((key: J) => typeof key !== "string" || !key || key.length > MAX_KEY)) {
    refusals.push("an empty or long effect key");
  }
  if (new Set(keys).size !== keys.length) refusals.push("a duplicate effect key");

  for (const create of plan.creates ?? []) {
    const name = `creates ${create.kind}/${create.metadata?.name}`;
    if (!own(create.kind) && create.kind !== "Task") refusals.push(`${name}: foreign kind`);
    if ("status" in create || create.metadata.uid || create.metadata.finalizers) {
      refusals.push(`${name}: status or identity`);
    }
    if ("fleet.dev/plugin" in (create.metadata.labels ?? {})) refusals.push(`${name}: creator`);
    if (!/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(create.metadata.name)) {
      refusals.push(`${name}: not a resource name`);
    }
    const kind = manifest.kinds.find((k: J) => k.kind === create.kind);
    if (kind) refusals.push(...schemaErrors(kind.spec, create.spec).map((e) => `${name}${e}`));
  }
  for (const patch of plan.patches ?? []) {
    const fields = Object.keys(patch.spec ?? {});
    if (
      patch.kind !== "Task" ||
      !patch.uid ||
      fields.some((f) => !["dispatch", "forge"].includes(f))
    ) {
      refusals.push(`patches ${patch.kind}/${patch.name}`);
    }
  }
  for (const append of plan.appends ?? []) {
    if (!append.uid || !append.key || append.key.length > MAX_KEY || !append.text?.trim()) {
      refusals.push(`appends ${append.task}`);
    }
  }
  for (const amend of plan.amends ?? []) {
    if (!amend.uid || !amend.text?.trim() || !Number.isInteger(amend.ifGeneration)) {
      refusals.push(`amends ${amend.task}`);
    }
  }
  for (const target of plan.deletes ?? []) {
    const self = target.kind === object.kind && target.name === object.metadata.name;
    if (self || !target.uid || !(own(target.kind) || target.kind === "Task")) {
      refusals.push(`deletes ${target.kind}/${target.name}`);
    }
  }
  return refusals;
}

const sum = (a: number, b: number) => a + b;
