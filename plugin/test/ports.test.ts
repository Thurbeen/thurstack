import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { observe } from "../src/observe.ts";
import { perform } from "../src/perform.ts";

const tracker = { adapter: "fake", project: "acme/app" };

function fakeDir(files: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), "thurstack-fake-"));
  for (const [name, data] of Object.entries(files)) {
    writeFileSync(join(dir, name), JSON.stringify(data));
  }
  return { dir, env: { THURSTACK_FAKE_DIR: dir } };
}

const ticket = (n: number, fields: object = {}) => ({
  key: `acme/app#${n}`,
  url: `https://tracker.test/acme/app/${n}`,
  title: `Ticket ${n}`,
  body: "Export the pantry as CSV.",
  type: "feature",
  labels: ["thurstack"],
  state: "open",
  comments: [],
  ...fields,
});

describe("the playbook probe", () => {
  it("reads a playbook's frontmatter from the pinned skills checkout", async () => {
    const got = await observe({ op: "readPlaybook", name: "feature" }, {});
    expect(got).toMatchObject({ known: { name: "feature", group: "deliver" } });
    expect((got as { known: { stages: { id: string }[] } }).known.stages.map((s) => s.id)).toEqual([
      "refine",
      "build",
      "review",
      "learn",
      "release",
    ]);
  });

  it("is Unknown for a playbook that does not exist or a name that is not one", async () => {
    expect(await observe({ op: "readPlaybook", name: "nope" }, {})).toMatchObject({
      unknown: { why: expect.stringMatching(/^NoPlaybook/) },
    });
    expect(await observe({ op: "readPlaybook", name: "../x" }, {})).toMatchObject({
      unknown: { why: expect.stringMatching(/^NoPlaybook/) },
    });
  });
});

describe("the fake tracker", () => {
  it("lists the open tickets that carry every intake label", async () => {
    const { env } = fakeDir({
      "tracker.json": {
        "acme/app": [ticket(1), ticket(2, { state: "closed" }), ticket(3, { labels: [] })],
      },
    });
    const got = await observe({ op: "listTickets", tracker, labels: ["thurstack"] }, env);
    expect(got).toEqual({
      known: {
        tickets: [
          {
            key: "acme/app#1",
            url: "https://tracker.test/acme/app/1",
            title: "Ticket 1",
            body: "Export the pantry as CSV.",
            type: "feature",
            labels: ["thurstack"],
          },
        ],
      },
    });
  });

  it("comments, edits a marked comment in place, reads comments back and files tickets", async () => {
    const { dir, env } = fakeDir({ "tracker.json": { "acme/app": [ticket(1)] } });
    const comment = (body: string, marker: string | null) => ({
      op: "comment",
      tracker,
      ticket: "acme/app#1",
      body,
      marker,
    });
    expect(await perform(comment("v1 <!-- thurstack:wi-1 -->", "wi-1"), env)).toEqual({
      done: { id: "1" },
    });
    expect(await perform(comment("v2 <!-- thurstack:wi-1 -->", "wi-1"), env)).toEqual({
      done: { id: "1", edited: true },
    });
    const read = await observe({ op: "readComments", tracker, ticket: "acme/app#1" }, env);
    expect(read).toMatchObject({
      known: { comments: [{ id: "1", body: "v2 <!-- thurstack:wi-1 -->", mine: true }] },
    });

    const filed = await perform(
      { op: "file", tracker, ticket: { title: "Slow export", body: "p99 2s", labels: [] } },
      env,
    );
    expect(filed).toEqual({ done: { key: "acme/app#2" } });
    const saved = JSON.parse(readFileSync(join(dir, "tracker.json"), "utf8"));
    expect(saved["acme/app"][1]).toMatchObject({ title: "Slow export", state: "open" });
  });

  it("is Unknown when its directory is not set, and fails a write it cannot make", async () => {
    expect(await observe({ op: "listTickets", tracker, labels: [] }, {})).toMatchObject({
      unknown: { why: expect.stringMatching(/THURSTACK_FAKE_DIR/) },
    });
    const { env } = fakeDir({ "tracker.json": {} });
    expect(
      await perform({ op: "comment", tracker, ticket: "acme/app#9", body: "x", marker: null }, env),
    ).toEqual({ failed: { why: "no ticket acme/app#9" } });
  });
});

describe("the fake platform, alert source and paging", () => {
  it("says where a change runs and which versions run", async () => {
    const { env } = fakeDir({
      "platform.json": {
        runs: { "https://forge.test/acme/app/pull/7": [{ environment: "prod", version: "v2" }] },
        versions: [{ service: "app", environment: "prod", version: "v2" }],
      },
    });
    const platform = { adapter: "fake" };
    const change = { url: "https://forge.test/acme/app/pull/7", head: "abc" };
    expect(await observe({ op: "whereRuns", platform, change }, env)).toEqual({
      known: { deployments: [{ environment: "prod", version: "v2" }] },
    });
    expect(await observe({ op: "listVersions", platform, scopes: ["app", "db"] }, env)).toEqual({
      known: { versions: [{ service: "app", environment: "prod", version: "v2" }] },
    });
  });

  it("lists firing alerts and records pages", async () => {
    const alert = { key: "a1", title: "5xx", severity: "high", text: "errors up" };
    const { dir, env } = fakeDir({ "alerts.json": { alerts: [alert] } });
    expect(await observe({ op: "listAlerts", alerts: { adapter: "fake" } }, env)).toEqual({
      known: { alerts: [alert] },
    });
    const page = { key: "p1", severity: "critical", title: "Down", text: "all 5xx" };
    expect(
      await perform({ op: "page", paging: { adapter: "fake", target: "oncall" }, page }, env),
    ).toEqual({ done: { id: "1" } });
    expect(JSON.parse(readFileSync(join(dir, "pages.json"), "utf8"))).toEqual({
      pages: [{ target: "oncall", ...page }],
    });
  });

  it("answers Unknown for an adapter it does not have, and fails such an effect", async () => {
    expect(await observe({ op: "listAlerts", alerts: { adapter: "nope" } }, {})).toEqual({
      unknown: { why: "no alerts adapter nope" },
    });
    expect(await perform({ op: "page", paging: { adapter: "nope" }, page: {} }, {})).toEqual({
      failed: { why: "no paging adapter nope" },
    });
    expect(await perform({ op: "dance" }, {})).toEqual({ failed: { why: "unknown effect dance" } });
  });
});
