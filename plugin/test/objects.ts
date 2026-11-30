import type { OpenChange } from "../src/ports/forge-listing.ts";
import type { J } from "../src/protocol.ts";

export const NOW = 1_800_000_000_000;
export const HEAD1 = "1".repeat(40);
export const HEAD2 = "2".repeat(40);

export function source(spec: J = {}, status: J = {}, name = "app"): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "ReviewSource",
    metadata: { name, uid: `uid-${name}`, generation: 1 },
    spec: {
      forge: { listing: "fake", host: "forge.test" },
      repositories: [{ project: "acme/app", url: "https://forge.test/acme/app.git" }],
      ...spec,
    },
    status,
  };
}

export function change(number: number, fields: Partial<OpenChange> = {}): OpenChange {
  return {
    number,
    url: `https://forge.test/acme/app/pull/${number}`,
    head: HEAD1,
    base: "main",
    draft: false,
    author: "alice",
    bot: false,
    deleted: false,
    labels: [],
    requestedReviewers: [],
    workerMark: null,
    ...fields,
  };
}

export function listed(changes: OpenChange[]): J {
  return { known: { changes } };
}

export function task(name: string, spec: J = {}, status: J = {}, metadata: J = {}): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "Task",
    metadata: { name, uid: `uid-${name}`, generation: 1, creationTimestamp: NOW, ...metadata },
    spec: { brief: "work", workspace: [], dispatch: false, ...spec },
    status,
  };
}

export function changeRequest(name: string, state: string, head: string | null = HEAD1): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "ChangeRequest",
    metadata: { name, uid: `uid-${name}` },
    spec: { url: "https://forge.test/acme/app/pull/7" },
    status: {
      ref: { kind: "fake", host: "forge.test", project: "acme/app", id: "7" },
      state: { value: state, seq: 1 },
      ...(head ? { head: { id: head, checks: "none", seq: 1 } } : {}),
    },
  };
}

export function review(spec: J = {}, status: J = {}, metadata: J = {}): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "Review",
    metadata: {
      name: "review-1",
      uid: "uid-review",
      generation: 1,
      labels: { "thurstack.dev/source": "app" },
      ...metadata,
    },
    spec: {
      source: "app",
      change: {
        host: "forge.test",
        project: "acme/app",
        number: 1,
        url: "https://forge.test/acme/app/pull/1",
      },
      workspace: ["git+https://forge.test/acme/app.git"],
      ...spec,
    },
    status,
  };
}

export function request(object: J, observations: J = {}): J {
  return { protocol: 1, plugin: "thurstack", id: "r", object, observations, now: NOW };
}
