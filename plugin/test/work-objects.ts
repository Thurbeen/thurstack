import { readPlaybook } from "../src/playbook-file.ts";
import type { J } from "../src/protocol.ts";
import { NOW, task } from "./objects.ts";

export const ITEM = "wi-acme-app-1-0000";
export const TICKET = { key: "acme/app#1", url: "https://tracker.test/acme/app/1" };

export function workSource(spec: J = {}, status: J = {}, name = "app"): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "WorkSource",
    metadata: { name, uid: `uid-${name}`, generation: 1 },
    spec: {
      tracker: { adapter: "fake", project: "acme/app" },
      intake: { labels: ["thurstack"] },
      workspace: ["git+https://forge.test/acme/app.git#main"],
      playbooks: { default: "feature", bug: "bugfix" },
      tasks: { default: { taskConfig: "work" } },
      ...spec,
    },
    status,
  };
}

export function workItem(spec: J = {}, status: J = {}, metadata: J = {}): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "WorkItem",
    metadata: {
      name: ITEM,
      uid: "uid-item",
      generation: 1,
      labels: { "thurstack.dev/work-source": "app" },
      ...metadata,
    },
    spec: {
      source: { kind: "WorkSource", name: "app" },
      playbook: "feature",
      input: { title: "Export the pantry", text: "As CSV, please.", url: TICKET.url },
      ticket: TICKET,
      workspace: ["git+https://forge.test/acme/app.git#main"],
      depth: 0,
      ...spec,
    },
    status,
  };
}

export function contract(name: string): J {
  const read = readPlaybook(name, {});
  if (!("known" in read)) throw new Error(read.unknown.why);
  return read.known;
}

export function stageTask(stage: string, spec: J = {}, status: J = {}, metadata: J = {}): J {
  return task(`${ITEM}-${stage}`, { dispatch: true, ...spec }, status, {
    labels: { "thurstack.dev/workitem": ITEM, "thurstack.dev/stage": stage },
    ...metadata,
  });
}

export function shipped(outputs: J, generation = 1, outcome = "shipped"): J {
  return { phase: "Concluded", result: { outcome, generation, outputs } };
}

export function seen(source: J, tasks: J[], more: J = {}): J {
  return {
    source: { known: source },
    tasks: { known: tasks },
    children: { known: [] },
    ...more,
  };
}

export { NOW };
