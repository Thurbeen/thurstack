import {
  alertSources,
  forgeListings,
  pagings,
  platforms,
  reviewEngines,
  trackers,
} from "./adapters/index.ts";
import { PLUGIN } from "./names.ts";

const WORK_ITEM_PHASES = [
  "Reading",
  "Queued",
  "Running",
  "Asking",
  "Blocked",
  "Waiting",
  "Merging",
  "Rollout",
  "Soaking",
  "Done",
  "Ended",
];

const text = { type: "string", minLength: 1 };
const texts = { type: "array", uniqueItems: true, items: text };
const flag = { type: "boolean" };
const resourceName = { type: "string", pattern: "^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$" };
const project = { type: "string", pattern: "^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)+$" };

function object(properties: Record<string, unknown>, required: string[] = []) {
  return { type: "object", additionalProperties: false, required, properties };
}

const identifier = { type: "string", pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" };
const envName = { type: "string", pattern: "^[A-Z_][A-Z0-9_]{0,127}$" };
const url = { type: "string", pattern: "^https?://\\S+$" };
const millis = (minimum: number) => ({ type: "integer", minimum });
const approvalClasses = [
  "release",
  "deploy",
  "delete",
  "archive",
  "spend",
  "permissions",
  "irreversible-user-visible",
  "contradicts-instruction",
];
const modes = ["inline", "task", "off"];

function adapterRef(
  registry: Record<string, unknown>,
  more: Record<string, unknown> = {},
  required: string[] = [],
) {
  return object(
    { adapter: { enum: Object.keys(registry) }, apiUrl: url, tokenEnv: envName, ...more },
    ["adapter", ...required],
  );
}

const tracker = adapterRef(trackers, { project: text }, ["project"]);
const paging = adapterRef(pagings, { target: text, severities: { ...texts, minItems: 1 } }, [
  "target",
]);
const placement = object({ taskConfig: resourceName, host: text });
const byIdentifier = (value: unknown) => ({
  type: "object",
  propertyNames: identifier,
  additionalProperties: value,
});

const adminException = {
  ...object({ allow: flag, reason: text, until: text }, ["allow"]),
  if: { properties: { allow: { const: true } } },
  then: { required: ["reason"] },
};

const merge = {
  oneOf: [
    { enum: ["auto", "ask"] },
    object({
      flow: { enum: ["direct", "auto-merge", "queue", "ask", "draft"] },
      method: { enum: ["squash", "rebase", "merge"] },
      admin: adminException,
    }),
  ],
};

const settings = {
  ...object({
    approval: { type: "array", uniqueItems: true, items: { enum: approvalClasses } },
    merge,
    gates: byIdentifier({ enum: ["auto", "person", "off"] }),
    stages: byIdentifier({ enum: modes }),
    review: object({
      mode: { enum: modes },
      post: flag,
      engine: { enum: reviewEngines.map((engine) => engine.name) },
      approveAt: { type: "integer", minimum: 1, maximum: 5 },
      source: resourceName,
    }),
    learn: flag,
    facts: texts,
    gate: { type: "array", items: object({ name: text, run: text }, ["name", "run"]) },
  }),
  if: {
    required: ["review"],
    properties: { review: { required: ["mode"], properties: { mode: { const: "task" } } } },
  },
  then: { properties: { review: { required: ["source"] } } },
};

const release = object({
  platform: adapterRef(platforms),
  environments: texts,
  soakMs: millis(60_000),
  rounds: { type: "integer", minimum: 1, maximum: 24 },
  pollMs: millis(60_000),
});

const delivery = {
  tasks: byIdentifier(placement),
  settings,
  capacity: object({ maxActive: { type: "integer", minimum: 1, maximum: 50 } }),
  route: text,
  paging,
};

const workSourceSpec = object(
  {
    tracker,
    intake: object({ labels: texts, types: { ...texts, minItems: 1 } }),
    workspace: { type: "array", minItems: 1, items: text },
    playbooks: {
      type: "object",
      additionalProperties: { type: "string", pattern: "^(skill:)?[a-z0-9]+(-[a-z0-9]+)*$" },
    },
    ...delivery,
    ready: object({ policy: { type: ["string", "null"] } }, ["policy"]),
    release,
    pollMs: millis(60_000),
  },
  ["tracker", "workspace", "playbooks"],
);

const workItemSpec = {
  ...object(
    {
      source: object({ kind: { enum: ["WorkSource", "MonitorSource"] }, name: resourceName }, [
        "kind",
        "name",
      ]),
      playbook: identifier,
      skill: identifier,
      input: object({ title: { type: "string" }, text: { type: "string" }, url: text }, [
        "title",
        "text",
      ]),
      ticket: object({ key: text, url: text }, ["key", "url"]),
      workspace: { type: "array", items: text },
      parent: resourceName,
      depth: { type: "integer", minimum: 0, maximum: 4 },
      change: object({ url: text, changeRequest: text }, ["url"]),
      handoff: { type: "object" },
    },
    ["source", "input", "workspace"],
  ),
  oneOf: [{ required: ["playbook"] }, { required: ["skill"] }],
};

const monitorSourceSpec = object(
  {
    scopes: {
      type: "array",
      minItems: 1,
      items: object({ name: text, objectives: texts }, ["name"]),
    },
    sweep: object({ everyMs: millis(60_000) }, ["everyMs"]),
    alerts: adapterRef(alertSources, { pollMs: millis(10_000) }),
    platform: adapterRef(platforms, { pollMs: millis(60_000) }),
    tracker,
    ...delivery,
    release: object({
      soakMs: millis(60_000),
      rounds: { type: "integer", minimum: 1, maximum: 24 },
    }),
    workspace: { type: "array", items: text },
  },
  ["scopes"],
);

function statusWithPhases(phases: string[]) {
  return { type: "object", required: ["phase"], properties: { phase: { enum: phases } } };
}

const reviewSourceSpec = object(
  {
    forge: object(
      {
        listing: { enum: Object.keys(forgeListings) },
        host: { type: "string", pattern: "^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$" },
        apiUrl: { type: "string", pattern: "^https?://\\S+$" },
        tokenEnv: { type: "string", pattern: "^[A-Z_][A-Z0-9_]{0,127}$" },
        login: text,
      },
      ["listing", "host"],
    ),
    repositories: {
      type: "array",
      maxItems: 50,
      items: object({ project, url: text, targetBranches: texts }, ["project", "url"]),
    },
    filters: object({
      drafts: flag,
      bots: flag,
      workerChanges: flag,
      ownChanges: flag,
      deletedAuthors: flag,
      staleAfterDays: { type: "integer", minimum: 1, maximum: 365 },
      requestedReviewer: text,
      authors: object({ exclude: texts, only: { ...texts, minItems: 1 } }),
      labels: object({ require: texts, exclude: texts }),
    }),
    review: object({
      post: flag,
      engine: { enum: reviewEngines.map((engine) => engine.name) },
      approveAt: { type: "integer", minimum: 1, maximum: 5 },
      guidance: { type: "string", minLength: 1, maxLength: 4000 },
    }),
    taskConfig: resourceName,
    capacity: object({ maxActive: { type: "integer", minimum: 1, maximum: 50 } }),
    dispatch: object({ by: { enum: ["policy", "person"] } }),
    suspend: flag,
    route: text,
    pollMs: { type: "integer", minimum: 60_000 },
  },
  ["forge", "repositories"],
);

const reviewSpec = object(
  {
    source: text,
    change: object(
      { host: text, project: text, number: { type: "integer", minimum: 1 }, url: text },
      ["host", "project", "number", "url"],
    ),
    workspace: { type: "array", items: text },
    changeRequest: text,
    build: text,
  },
  ["source", "change", "workspace"],
);

export function manifest() {
  return {
    protocol: 1,
    name: PLUGIN,
    kinds: [
      {
        kind: "ReviewSource",
        pollMs: 300_000,
        spec: reviewSourceSpec,
        status: statusWithPhases(["Listing", "Suspended"]),
      },
      {
        kind: "Review",
        pollMs: 60_000,
        finalizer: true,
        immutableSpec: true,
        spec: reviewSpec,
        status: statusWithPhases(["Queued", "Reviewing", "Reviewed", "Cancelled", "Retiring"]),
      },
      {
        kind: "WorkSource",
        pollMs: 300_000,
        spec: workSourceSpec,
        status: statusWithPhases(["Listing"]),
      },
      {
        kind: "WorkItem",
        pollMs: 60_000,
        finalizer: true,
        immutableSpec: true,
        spec: workItemSpec,
        status: statusWithPhases(WORK_ITEM_PHASES),
      },
      {
        kind: "MonitorSource",
        pollMs: 60_000,
        spec: monitorSourceSpec,
        status: statusWithPhases(["Watching"]),
      },
    ],
  };
}
