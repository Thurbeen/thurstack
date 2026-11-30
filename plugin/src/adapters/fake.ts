import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AlertSource } from "../ports/alerts.ts";
import type { Env, Outcome } from "../ports/outcome.ts";
import type { Paging } from "../ports/paging.ts";
import type { Platform } from "../ports/platform.ts";
import { markOf, type Tracker } from "../ports/tracker.ts";
import type { J, Observation } from "../protocol.ts";

export const FAKE_DIR = "THURSTACK_FAKE_DIR";
export const FAKE_AUTHOR = "thurstack";

function file(env: Env, name: string): string | null {
  const dir = env[FAKE_DIR];
  return dir ? join(dir, name) : null;
}

function load<T>(env: Env, name: string, empty: T): Observation<T> {
  const path = file(env, name);
  if (!path) return { unknown: { why: `${FAKE_DIR} is not set` } };
  try {
    return { known: existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : empty };
  } catch (e) {
    return { unknown: { why: `Unreadable: ${(e as Error).message}` } };
  }
}

function update(env: Env, name: string, change: (data: J) => J): Outcome {
  const data = load<J>(env, name, {});
  if ("unknown" in data) return { failed: { why: data.unknown.why } };
  try {
    const result = change(data.known);
    writeFileSync(file(env, name)!, JSON.stringify(data.known, null, 2));
    return { done: result };
  } catch (e) {
    return { failed: { why: (e as Error).message } };
  }
}

export const fakeTracker: Tracker = {
  async listTickets(ref, labels, env) {
    const data = load<J>(env, "tracker.json", {});
    if ("unknown" in data) return data;
    const tickets = (data.known[ref.project] ?? [])
      .filter((t: J) => t.state !== "closed")
      .filter((t: J) => labels.every((label) => (t.labels ?? []).includes(label)))
      .map((t: J) => ({
        key: String(t.key),
        url: String(t.url),
        title: String(t.title ?? ""),
        body: String(t.body ?? ""),
        type: t.type ?? null,
        labels: t.labels ?? [],
      }));
    return { known: { tickets } };
  },

  async readComments(ref, key, env) {
    const data = load<J>(env, "tracker.json", {});
    if ("unknown" in data) return data;
    const ticket = (data.known[ref.project] ?? []).find((t: J) => t.key === key);
    if (!ticket) return { unknown: { why: `no ticket ${key}` } };
    const comments = (ticket.comments ?? []).map((c: J) => ({
      id: String(c.id),
      author: String(c.author),
      body: String(c.body),
      at: Number(c.at),
      mine: markOf(String(c.body)) !== null,
    }));
    return { known: { comments } };
  },

  async comment(ref, key, body, marker, env) {
    return update(env, "tracker.json", (data) => {
      const ticket = (data[ref.project] ?? []).find((t: J) => t.key === key);
      if (!ticket) throw new Error(`no ticket ${key}`);
      ticket.comments ??= [];
      const existing = marker
        ? ticket.comments.find((c: J) => markOf(String(c.body)) === marker)
        : null;
      if (existing) {
        existing.body = body;
        return { id: existing.id, edited: true };
      }
      const id = String(ticket.comments.length + 1);
      ticket.comments.push({ id, author: FAKE_AUTHOR, body, at: Date.now() });
      return { id };
    });
  },

  async file(ref, ticket, env) {
    return update(env, "tracker.json", (data) => {
      data[ref.project] ??= [];
      const key = `${ref.project}#${data[ref.project].length + 1}`;
      data[ref.project].push({ key, url: `fake://${key}`, state: "open", comments: [], ...ticket });
      return { key };
    });
  },
};

export const fakePlatform: Platform = {
  async whereRuns(_ref, change, env) {
    const data = load<J>(env, "platform.json", {});
    if ("unknown" in data) return data;
    return { known: { deployments: data.known.runs?.[change.url] ?? [] } };
  },

  async listVersions(_ref, scopes, env) {
    const data = load<J>(env, "platform.json", {});
    if ("unknown" in data) return data;
    const versions = (data.known.versions ?? []).filter((v: J) => scopes.includes(v.service));
    return { known: { versions } };
  },
};

export const fakeAlerts: AlertSource = {
  async listAlerts(_ref, env) {
    const data = load<J>(env, "alerts.json", { alerts: [] });
    if ("unknown" in data) return data;
    return { known: { alerts: data.known.alerts ?? [] } };
  },
};

export const fakePaging: Paging = {
  async page(ref, page, env) {
    return update(env, "pages.json", (data) => {
      data.pages ??= [];
      data.pages.push({ target: ref.target, ...page });
      return { id: String(data.pages.length) };
    });
  },
};
