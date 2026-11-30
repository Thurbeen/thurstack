import { forgeListings, reviewEngines } from "./adapters/index.ts";
import { PLUGIN } from "./names.ts";

const text = { type: "string", minLength: 1 };
const texts = { type: "array", uniqueItems: true, items: text };
const flag = { type: "boolean" };
const resourceName = { type: "string", pattern: "^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$" };
const project = { type: "string", pattern: "^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)+$" };

function object(properties: Record<string, unknown>, required: string[] = []) {
  return { type: "object", additionalProperties: false, required, properties };
}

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
      requestedReviewer: text,
      authors: object({ exclude: texts, only: { ...texts, minItems: 1 } }),
      labels: object({ require: texts, exclude: texts }),
    }),
    review: object({
      post: flag,
      engine: { enum: reviewEngines.map((engine) => engine.name) },
      approveAt: { type: "integer", minimum: 1, maximum: 5 },
    }),
    taskConfig: resourceName,
    capacity: object({ maxActive: { type: "integer", minimum: 1, maximum: 50 } }),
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
        status: statusWithPhases(["Listing"]),
      },
      {
        kind: "Review",
        pollMs: 60_000,
        finalizer: true,
        immutableSpec: true,
        spec: reviewSpec,
        status: statusWithPhases(["Queued", "Reviewing", "Reviewed", "Cancelled", "Retiring"]),
      },
    ],
  };
}
