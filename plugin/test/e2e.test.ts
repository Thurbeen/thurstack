import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LABEL_REVIEW_SOURCE, LABEL_SOURCE } from "../src/names.ts";
import type { J } from "../src/protocol.ts";
import { documentedObjects } from "./documented.ts";
import { HEAD1, HEAD2, change } from "./objects.ts";

const FLEET = process.env.FLEET_BIN;
const PLUGIN_KINDS = [
  "ReviewSource",
  "Review",
  "WorkSource",
  "WorkItem",
  "MonitorSource",
  "ChangeRequest",
];
const PLUGIN = resolve(import.meta.dirname, "../src/plugin.ts");

if (!FLEET && process.env.FLEET_E2E_REQUIRED) {
  throw new Error("FLEET_E2E_REQUIRED is set but FLEET_BIN is not");
}

class Fleet {
  root = mkdtempSync(join(tmpdir(), "thurstack-e2e-"));
  config = join(this.root, "fleet.toml");
  listing = join(this.root, "listing");
  forge = join(this.root, "forge");
  fakes = join(this.root, "fakes");

  constructor() {
    mkdirSync(this.listing);
    mkdirSync(this.forge);
    mkdirSync(this.fakes);
    writeFileSync(
      this.config,
      [
        "version = 1",
        "[data]",
        'dir = "data"',
        "[runtime]",
        'kind = "fake"',
        'dir = "fake"',
        "[forge.hosts]",
        '"forge.test" = { kind = "fake", dir = "forge" }',
        "[plugins.thurstack]",
        `program = ${JSON.stringify(process.execPath)}`,
        `args = [${JSON.stringify(PLUGIN)}]`,
        `cwd = ${JSON.stringify(this.root)}`,
        'tasks = "own"',
        'passEnv = ["THURSTACK_FAKE_FORGE_DIR", "THURSTACK_FAKE_DIR"]',
        "",
      ].join("\n"),
    );
    this.listChanges([]);
  }

  run(...args: string[]): string {
    const r = spawnSync(FLEET!, ["--config", this.config, ...args], {
      cwd: this.root,
      env: {
        PATH: process.env.PATH ?? "",
        HOME: this.root,
        THURSTACK_FAKE_FORGE_DIR: this.listing,
        THURSTACK_FAKE_DIR: this.fakes,
      },
      encoding: "utf8",
      timeout: 60_000,
    });
    if (r.status !== 0) throw new Error(`fleet ${args.join(" ")}: ${r.stdout}\n${r.stderr}`);
    return r.stdout;
  }

  apply(object: J) {
    const path = join(this.root, "apply.json");
    writeFileSync(path, JSON.stringify(object));
    this.run("apply", "-f", path);
  }

  get(kind: string, name: string): J {
    return JSON.parse(this.run("get", kind, name));
  }

  list(kind: string): J[] {
    if (!existsSync(join(this.root, "data/objects", kind))) return [];
    const all = JSON.parse(this.run("list", kind, "--json"));
    return (Array.isArray(all) ? all : all.items).filter((o: J) => !o.metadata.deletionTimestamp);
  }

  sweep() {
    for (const kind of PLUGIN_KINDS) this.skipWaits(kind);
    this.letSessionsRest();
    this.run("reconcile");
  }

  passBeforeNextListing(kind: string) {
    const dir = join(this.root, "data/objects", kind);
    for (const file of readdirSync(dir)) {
      const object = JSON.parse(readFileSync(join(dir, file), "utf8"));
      if (object.status?.notBefore == null || object.status.notBefore > Date.now() + 60_000) {
        continue;
      }
      object.status.notBefore = 0;
      writeFileSync(join(dir, file), JSON.stringify(object));
    }
    this.run("reconcile");
  }

  letSessionsRest() {
    const path = join(this.root, "fake/state.json");
    if (!existsSync(path)) return;
    const state = JSON.parse(readFileSync(path, "utf8"));
    for (const session of Object.values<J>(state.sessions ?? {})) session.atRest = true;
    writeFileSync(path, JSON.stringify(state));
  }

  skipWaits(kind: string) {
    const dir = join(this.root, "data/objects", kind);
    const files = existsSync(dir) ? readdirSync(dir) : [];
    for (const file of files) {
      const object = JSON.parse(readFileSync(join(dir, file), "utf8"));
      if (!object.status) continue;
      object.status.notBefore = 0;
      for (const repository of Object.values<J>(object.status.repositories ?? {})) {
        repository.listedAt &&= 1;
      }
      object.status.listedAt &&= 1;
      object.status.nextSweepAt &&= 1;
      for (const stage of Object.values<J>(object.status.stages ?? {})) stage.nextRoundAt &&= 1;
      for (const key of Object.keys(object.status.polledAt ?? {})) object.status.polledAt[key] = 1;
      writeFileSync(join(dir, file), JSON.stringify(object));
    }
  }

  listChanges(changes: object[]) {
    writeFileSync(join(this.listing, "changes.json"), JSON.stringify({ "acme/app": changes }));
  }

  forgeChange(number: number, state: string, head: string) {
    const path = join(this.forge, "state.json");
    const current = JSON.parse(readFileSync(path, { encoding: "utf8", flag: "a+" }) || "{}");
    current.changes = {
      ...current.changes,
      [`acme/app/${number}`]: {
        state,
        head: { id: head, checks: "none" },
        reviewDecision: "none",
        mergeable: { value: null, reason: null },
        threads: { unresolved: 0 },
      },
    };
    writeFileSync(path, JSON.stringify(current));
  }

  reviewTasks(): J[] {
    return this.list("Task").filter((t) => t.metadata.labels?.["thurstack.dev/review"]);
  }
}

function applySource(fleet: Fleet, spec: J = {}) {
  fleet.apply({
    apiVersion: "fleet/v1alpha1",
    kind: "TaskConfig",
    metadata: { name: "review" },
    spec: { harness: "claude-code" },
  });
  fleet.apply({
    apiVersion: "fleet/v1alpha1",
    kind: "ReviewSource",
    metadata: { name: "app" },
    spec: {
      forge: { listing: "fake", host: "forge.test" },
      repositories: [{ project: "acme/app", url: "https://forge.test/acme/app.git" }],
      taskConfig: "review",
      review: { approveAt: 5 },
      ...spec,
    },
  });
}

describe.skipIf(!FLEET)("the plugin under a real fleet", { timeout: 120_000 }, () => {
  it("is registered with its kinds", () => {
    const fleet = new Fleet();
    expect(JSON.parse(fleet.run("list", "plugins", "--json"))).toEqual([
      {
        available: true,
        kinds: ["ReviewSource", "Review", "WorkSource", "WorkItem", "MonitorSource"],
        name: "thurstack",
        protocol: 1,
      },
    ]);
    expect(() => applySource(fleet, { review: { engine: "nope" } })).toThrow(/JSON Schema/);
  });

  it("stores every example of docs/plugin", () => {
    const fleet = new Fleet();
    const examples = documentedObjects(PLUGIN_KINDS);
    for (const { object } of examples) fleet.apply(object);
    expect(examples.map(({ object }) => fleet.get(object.kind, object.metadata.name).kind)).toEqual(
      examples.map(({ object }) => object.kind),
    );
  });

  it("lists a repository named twice once, and says so", () => {
    const fleet = new Fleet();
    const repository = { project: "acme/app", url: "https://forge.test/acme/app.git" };
    applySource(fleet, { repositories: [repository, { ...repository, targetBranches: ["main"] }] });
    fleet.listChanges([change(1)]);
    fleet.run("reconcile");
    fleet.passBeforeNextListing("ReviewSource");
    expect(fleet.list("Review")).toHaveLength(1);
    expect(attention(fleet.get("reviewsource", "app"))).toMatchObject({
      status: "True",
      reason: "InvalidSpec",
      message: "repositories names acme/app twice; the first entry is used",
    });
  });

  it("reviews a change a person opened, follows its pushes and retires with it", () => {
    const fleet = new Fleet();
    fleet.listChanges([change(1), change(2, { workerMark: "uid-someone" })]);
    applySource(fleet);
    fleet.run("reconcile");
    fleet.sweep();
    fleet.sweep();

    const [mine] = fleet.list("Review");
    const [reviewTask] = fleet.reviewTasks();
    expect(fleet.list("Review")).toHaveLength(1);
    expect(mine.spec.change.number).toBe(1);
    expect(reviewTask.spec.brief.split("\n")[0]).toBe("Use the thurstack skill. Skill: review.");
    expect(reviewTask.spec.brief).toContain("review.approveAt: 5");
    expect(reviewTask.spec.brief).toContain("- review.engine: generic");
    expect(reviewTask.spec.brief).not.toContain("thurview");
    expect(reviewTask.spec.dispatch).toBe(true);
    expect(reviewTask.metadata.labels[LABEL_SOURCE]).toBe("app");

    fleet.run("reconcile");
    const briefed = fleet.get("task", reviewTask.metadata.name);
    expect(briefed.status.phase).toBe("Briefed");
    fleet.run(
      "result",
      reviewTask.metadata.name,
      "--generation",
      String(briefed.status.brief.generation),
      "--outcome",
      "shipped",
      "--output",
      'verdict="approve"',
      "--output",
      "confidence=5",
    );
    fleet.sweep();
    expect(fleet.get("review", mine.metadata.name).status).toMatchObject({
      phase: "Reviewed",
      reviewed: { head: HEAD1, confidence: 5, verdict: "approve" },
    });

    fleet.listChanges([change(1, { head: HEAD2 })]);
    fleet.sweep();
    fleet.sweep();
    const amended = fleet.get("task", reviewTask.metadata.name);
    expect(amended.spec.amendments).toHaveLength(1);
    expect(amended.spec.amendments[0].reason).toBe(`head ${HEAD2}`);
    expect(fleet.get("review", mine.metadata.name).status.phase).toBe("Reviewing");

    fleet.listChanges([]);
    fleet.sweep();
    fleet.sweep();
    fleet.sweep();
    expect(fleet.list("Review")).toEqual([]);
    expect(fleet.reviewTasks()).toEqual([]);
  });

  it("starts the review as soon as a build Task declares its change", () => {
    const fleet = new Fleet();
    fleet.forgeChange(7, "draft", HEAD1);
    applySource(fleet, { repositories: [] });
    fleet.apply({
      apiVersion: "fleet/v1alpha1",
      kind: "Task",
      metadata: { name: "build-7", labels: { [LABEL_REVIEW_SOURCE]: "app" } },
      spec: { harness: "claude-code", brief: "build", workspace: [], dispatch: true },
    });
    fleet.run("reconcile");
    fleet.sweep();
    expect(fleet.list("Review")).toEqual([]);

    fleet.run("declare", "build-7", "--change-request", "https://forge.test/acme/app/pull/7");
    fleet.sweep();
    fleet.sweep();

    const [mine] = fleet.list("Review");
    expect(mine.spec).toMatchObject({ build: "build-7", change: { number: 7 } });
    expect(fleet.get("task", "build-7").status.result).toBeUndefined();
    expect(fleet.reviewTasks()).toHaveLength(1);
    expect(fleet.reviewTasks()[0].spec.brief).toContain(`pull/7 at head ${HEAD1}`);
  });

  it("skips own, deleted-author and stale changes, and leaves dispatch to a person", () => {
    const fleet = new Fleet();
    const fresh = Date.now();
    const old = fresh - 30 * 86_400_000;
    fleet.listChanges([
      { ...change(1), headAt: fresh },
      { ...change(2, { author: "Reviewer[bot]" }), headAt: fresh },
      { ...change(3, { author: "", deleted: true }), headAt: fresh },
      { ...change(4), headAt: old },
    ]);
    applySource(fleet, {
      forge: { listing: "fake", host: "forge.test", login: "reviewer" },
      filters: { ownChanges: false, deletedAuthors: false, staleAfterDays: 14 },
      review: { engine: "generic", guidance: "Check every migration twice." },
      dispatch: { by: "person" },
    });
    fleet.run("reconcile");
    fleet.sweep();
    fleet.sweep();

    const status = fleet.get("reviewsource", "app").status;
    expect(status.account).toEqual({ login: "reviewer" });
    expect(
      Object.values<J>(status.changes).map((entry) => [entry.number, entry.excluded ?? null]),
    ).toEqual([
      [1, null],
      [2, "own"],
      [3, "deleted"],
      [4, "stale"],
    ]);
    const [reviewTask] = fleet.reviewTasks();
    expect(fleet.reviewTasks()).toHaveLength(1);
    expect(reviewTask.spec.dispatch).toBe(false);
    expect(reviewTask.spec.brief).toContain("Check every migration twice.");
    expect(reviewTask.spec.brief).toContain("- review.engine: generic");
    expect(fleet.list("Review")[0].status.phase).toBe("Queued");
  });

  it("lists and creates nothing while suspended", () => {
    const fleet = new Fleet();
    applySource(fleet, { suspend: true });
    fleet.listChanges([change(1)]);
    fleet.run("reconcile");
    fleet.sweep();
    expect(fleet.list("Review")).toEqual([]);
    expect(fleet.get("reviewsource", "app").status.phase).toBe("Suspended");

    applySource(fleet, { suspend: false });
    fleet.sweep();
    fleet.passBeforeNextListing("ReviewSource");
    expect(fleet.list("Review")).toHaveLength(1);
  });

  it("reviews a change two sources list once, and says so on the second", () => {
    const fleet = new Fleet();
    fleet.listChanges([change(1)]);
    applySource(fleet);
    fleet.run("reconcile");
    const { apiVersion, kind, spec } = fleet.get("reviewsource", "app");
    fleet.apply({ apiVersion, kind, metadata: { name: "other" }, spec });
    fleet.sweep();
    fleet.sweep();

    expect(fleet.list("Review").map((r) => r.spec.source)).toEqual(["app"]);
    const overlap = fleet
      .get("reviewsource", "other")
      .status.conditions.find((c: J) => c.type === "Overlap");
    expect(overlap).toMatchObject({ status: "True", reason: "OtherSource", message: "acme/app#1" });
    expect(attention(fleet.get("reviewsource", "other")).status).toBe("False");
  });

  it("reviews every eligible change behind 120 drafts without waiting for the next listing", () => {
    const fleet = new Fleet();
    const drafts = Array.from({ length: 120 }, (_, at) => change(100 + at, { draft: true }));
    const eligible = Array.from({ length: 25 }, (_, at) => change(300 + at));
    fleet.listChanges([...drafts, ...eligible]);
    applySource(fleet, { capacity: { maxActive: 1 } });
    fleet.run("reconcile");
    for (let pass = 0; pass < 6; pass++) fleet.passBeforeNextListing("ReviewSource");

    expect(fleet.list("Review")).toHaveLength(25);
    const source = fleet.get("reviewsource", "app");
    expect(source.status.notBefore - Date.now()).toBeGreaterThan(60_000);
  });
});

function attention(object: J): J {
  return object.status.conditions.find((c: J) => c.type === "NeedsAttention");
}

function writeFake(fleet: Fleet, name: string, data: unknown) {
  writeFileSync(join(fleet.fakes, name), JSON.stringify(data));
}

function readFake(fleet: Fleet, name: string): J {
  return JSON.parse(readFileSync(join(fleet.fakes, name), "utf8"));
}

function sweepUntil(fleet: Fleet, what: string, done: () => boolean, passes = 8) {
  for (let pass = 0; pass < passes; pass++) {
    if (done()) return;
    fleet.sweep();
  }
  if (!done()) throw new Error(`still waiting for ${what} after ${passes} passes`);
}

function stageTask(fleet: Fleet, stage: string): J | undefined {
  return fleet.list("Task").find((t) => t.metadata.labels?.["thurstack.dev/stage"] === stage);
}

function briefed(fleet: Fleet, stage: string, amendments = 0): J {
  let task: J | undefined;
  sweepUntil(fleet, `the ${stage} Task to be briefed with ${amendments} amendments`, () => {
    task = stageTask(fleet, stage);
    return (
      task?.status?.phase === "Briefed" &&
      task.status.brief?.generation === task.metadata.generation &&
      (task.spec.amendments?.length ?? 0) === amendments
    );
  });
  return task!;
}

function ship(fleet: Fleet, task: J, outputs: Record<string, unknown>) {
  fleet.run(
    "result",
    task.metadata.name,
    "--generation",
    String(task.status.brief.generation),
    "--outcome",
    "shipped",
    ...Object.entries(outputs).flatMap(([name, value]) => [
      "--output",
      `${name}=${JSON.stringify(value)}`,
    ]),
  );
}

const TICKET_URL = "https://tracker.test/acme/app/1";

function applyWorkSource(fleet: Fleet) {
  fleet.apply({
    apiVersion: "fleet/v1alpha1",
    kind: "TaskConfig",
    metadata: { name: "work" },
    spec: { harness: "claude-code" },
  });
  fleet.apply({
    apiVersion: "fleet/v1alpha1",
    kind: "WorkSource",
    metadata: { name: "app" },
    spec: {
      tracker: { adapter: "fake", project: "acme/app" },
      intake: { labels: ["thurstack"] },
      workspace: ["git+https://forge.test/acme/app.git#main"],
      playbooks: { default: "feature", bug: "bugfix" },
      tasks: { default: { taskConfig: "work" } },
      settings: { merge: "auto", review: { mode: "inline" } },
      release: {
        platform: { adapter: "fake" },
        environments: ["prod"],
        soakMs: 60_000,
        rounds: 2,
      },
    },
  });
}

describe.skipIf(!FLEET)("the delivery loop under a real fleet", { timeout: 300_000 }, () => {
  it("takes one ticket through feature: refine, build, inline review, merge, release healthy", () => {
    const fleet = new Fleet();
    writeFake(fleet, "tracker.json", {
      "acme/app": [
        {
          key: "acme/app#1",
          url: TICKET_URL,
          title: "Export the pantry",
          body: "As CSV, please.",
          type: "feature",
          labels: ["thurstack"],
          state: "open",
          comments: [],
        },
      ],
    });
    applyWorkSource(fleet);
    fleet.run("reconcile");

    const refine = briefed(fleet, "refine");
    const [item] = fleet.list("WorkItem");
    expect(item.spec).toMatchObject({ playbook: "feature", ticket: { url: TICKET_URL } });
    expect(refine.spec.brief.split("\n")[0]).toBe(
      "Use the thurstack skill. Playbook: feature. Stage: refine.",
    );
    expect(refine.metadata.labels).toMatchObject({
      "thurstack.dev/workitem": item.metadata.name,
      "thurstack.dev/stage": "refine",
      "thurstack.dev/playbook": "feature",
    });

    fleet.run(
      "declare",
      refine.metadata.name,
      "--json",
      JSON.stringify({
        kind: "Question",
        id: "gate-scope-g1",
        text: "Ship CSV only? A yes, B no.",
      }),
    );
    fleet.run(
      "declare",
      refine.metadata.name,
      "--json",
      JSON.stringify({ kind: "Ruling", id: "r1", text: "CSV before XLSX", reason: "simplest" }),
    );
    const comments = () => readFake(fleet, "tracker.json")["acme/app"][0].comments as J[];
    sweepUntil(fleet, "the Question on the ticket", () =>
      comments().some((c) => c.body.includes("Ship CSV only?")),
    );
    const tracker = readFake(fleet, "tracker.json");
    tracker["acme/app"][0].comments.push({
      id: "99",
      author: "alice",
      body: "A, CSV only.",
      at: Date.now() + 1000,
    });
    writeFake(fleet, "tracker.json", tracker);
    sweepUntil(
      fleet,
      "the answer in the refine Task's inbox",
      () => fleet.get("task", refine.metadata.name).status.answered?.["gate-scope-g1"] != null,
    );

    const declareOnRefine = (fact: J) =>
      fleet.run("declare", refine.metadata.name, "--json", JSON.stringify(fact));
    const waitsOnPerson = () =>
      fleet
        .get("workitem", item.metadata.name)
        .status.conditions.find((c: J) => c.type === "WaitingOnPerson").status;
    declareOnRefine({ kind: "Question", id: "gate-scope-2-g1", text: "Drop the old table?" });
    sweepUntil(fleet, "the second Question on the ticket", () =>
      comments().some((c) => c.body.includes("Drop the old table?")),
    );
    declareOnRefine({
      kind: "QuestionClosed",
      id: "close-gate-scope-2-g1",
      question: "gate-scope-2-g1",
      reason: "The export keeps the old table.",
      replacedBy: "gate-scope-3-g1",
    });
    sweepUntil(fleet, "the item to stop waiting", () => waitsOnPerson() === "False");
    declareOnRefine({ kind: "Question", id: "gate-scope-3-g1", text: "Rename the old table?" });
    sweepUntil(fleet, "the replacement on the ticket", () =>
      comments().some((c) => c.body.includes("Rename the old table?")),
    );
    const replied = readFake(fleet, "tracker.json");
    replied["acme/app"][0].comments.push({
      id: "100",
      author: "alice",
      body: "Yes, rename it.",
      at: Date.now() + 2000,
    });
    writeFake(fleet, "tracker.json", replied);
    const answers = () => fleet.get("task", refine.metadata.name).status.answered ?? {};
    sweepUntil(fleet, "the reply on the replacement", () => answers()["gate-scope-3-g1"] != null);
    expect(answers()["gate-scope-2-g1"]).toBeUndefined();

    ship(fleet, fleet.get("task", refine.metadata.name), {
      decisions: ["CSV only"],
      acceptance: ["GET /export.csv returns the pantry"],
      plan: { steps: ["endpoint", "button"] },
    });
    const build = briefed(fleet, "build");
    expect(build.spec.brief).toContain("> refine: {");
    expect(build.spec.brief).toContain("GET /export.csv returns the pantry");
    expect(build.spec.brief).toContain("build (then publish), review, learn");

    const changeUrl = "https://forge.test/acme/app/pull/7";
    fleet.forgeChange(7, "draft", HEAD1);
    fleet.run("declare", build.metadata.name, "--change-request", changeUrl);
    ship(fleet, build, { changeUrl, evidence: ["pnpm test: 41 passed"], verdict: "approve" });

    let release: J | undefined;
    sweepUntil(fleet, "the release WorkItem to wait for the merge", () => {
      release = fleet.list("WorkItem").find((w) => w.spec.playbook === "release");
      return release?.status?.phase === "Merging";
    });
    expect(release!.spec.change).toMatchObject({ url: changeUrl });

    fleet.forgeChange(7, "merged", HEAD2);
    sweepUntil(
      fleet,
      "the release WorkItem to wait for the rollout",
      () => fleet.get("workitem", release!.metadata.name).status.phase === "Rollout",
    );
    writeFake(fleet, "platform.json", {
      runs: { [changeUrl]: [{ environment: "prod", version: "v2" }] },
    });
    const watch = briefed(fleet, "watch");
    expect(watch.spec.brief.split("\n")[0]).toBe(
      "Use the thurstack skill. Playbook: release. Stage: watch.",
    );
    expect(watch.spec.brief).toContain("prod: v2");

    ship(fleet, watch, { verdict: "healthy", checks: ["export.csv 200"] });
    const round2 = briefed(fleet, "watch", 1);
    expect(round2.spec.amendments[0].reason).toBe("round 2");
    ship(fleet, round2, { verdict: "healthy", checks: ["export.csv 200"] });

    sweepUntil(
      fleet,
      "the feature WorkItem to be done",
      () => fleet.get("workitem", item.metadata.name).status.phase === "Done",
    );
    sweepUntil(fleet, "the stage Tasks to retire", () => fleet.list("Task").length === 0);
    const status = comments().find((c) => c.body.includes(`thurstack:${item.metadata.name} `));
    expect(status?.body).toContain("Done");
    expect(status?.body).toContain("CSV before XLSX");
  });
});

describe.skipIf(!FLEET)("the monitor kinds under a real fleet", { timeout: 300_000 }, () => {
  it("tries a Page that failed twice more, then asks for a person", () => {
    const fleet = new Fleet();
    writeFake(fleet, "alerts.json", {
      alerts: [{ key: "app-5xx", title: "app 5xx above 2%", severity: "high", text: "5xx at 4%" }],
    });
    fleet.apply({
      apiVersion: "fleet/v1alpha1",
      kind: "TaskConfig",
      metadata: { name: "operate" },
      spec: { harness: "claude-code" },
    });
    fleet.apply({
      apiVersion: "fleet/v1alpha1",
      kind: "MonitorSource",
      metadata: { name: "prod" },
      spec: {
        scopes: [{ name: "app" }],
        alerts: { adapter: "fake" },
        paging: { adapter: "fake", target: "app-oncall" },
        tasks: { default: { taskConfig: "operate" } },
      },
    });
    fleet.run("reconcile");
    const check = briefed(fleet, "check");
    writeFileSync(join(fleet.fakes, "pages.json"), "not JSON");
    fleet.run(
      "declare",
      check.metadata.name,
      "--json",
      JSON.stringify({ kind: "Page", id: "p1", severity: "critical", text: "checkout down" }),
    );
    const item = () => fleet.list("WorkItem")[0];
    sweepUntil(
      fleet,
      "the failed page to need a person",
      () => attention(item()).reason === "WriteBackFailed",
    );
    const page = `page/${check.metadata.name}/p1`;
    expect(attention(item()).message).toContain(`${page}: Unreadable`);
    expect(Object.keys(item().status.effects).sort()).toEqual(
      expect.arrayContaining([page, `retry/2/${page}`, `retry/3/${page}`]),
    );
    expect(Object.keys(item().status.effects)).not.toContain(`retry/4/${page}`);
  });

  it("schedules a sweep, turns one alert into one alert Task, and pages a declared Page", () => {
    const fleet = new Fleet();
    writeFake(fleet, "alerts.json", {
      alerts: [{ key: "app-5xx", title: "app 5xx above 2%", severity: "high", text: "5xx at 4%" }],
    });
    fleet.apply({
      apiVersion: "fleet/v1alpha1",
      kind: "TaskConfig",
      metadata: { name: "operate" },
      spec: { harness: "claude-code" },
    });
    fleet.apply({
      apiVersion: "fleet/v1alpha1",
      kind: "MonitorSource",
      metadata: { name: "prod" },
      spec: {
        scopes: [{ name: "app", objectives: ["99.9% of requests succeed"] }],
        sweep: { everyMs: 3_600_000 },
        alerts: { adapter: "fake" },
        paging: { adapter: "fake", target: "app-oncall" },
        tasks: { default: { taskConfig: "operate" } },
      },
    });
    fleet.run("reconcile");

    const sweep = briefed(fleet, "monitor");
    const check = briefed(fleet, "check");
    expect(sweep.spec.brief.split("\n")[0]).toBe(
      "Use the thurstack skill. Playbook: health-sweep. Stage: monitor.",
    );
    expect(sweep.spec.brief).toContain("99.9% of requests succeed");
    expect(check.spec.brief.split("\n")[0]).toBe(
      "Use the thurstack skill. Playbook: alert. Stage: check.",
    );
    expect(check.spec.brief).toContain("> 5xx at 4%");
    const monitor = fleet.get("monitorsource", "prod");
    expect(monitor.status.nextSweepAt).toBeGreaterThan(Date.now() + 3_000_000);

    fleet.sweep();
    fleet.sweep();
    const items = fleet
      .list("WorkItem")
      .map((item) => item.spec.playbook)
      .sort();
    expect(items).toEqual(["alert", "health-sweep"]);
    expect(fleet.get("monitorsource", "prod").status.sweeps.skipped).toBeGreaterThan(0);

    fleet.run(
      "declare",
      check.metadata.name,
      "--json",
      JSON.stringify({ kind: "Page", id: "p1", severity: "critical", text: "checkout down" }),
    );
    sweepUntil(fleet, "the page", () => {
      try {
        return readFake(fleet, "pages.json").pages.length === 1;
      } catch {
        return false;
      }
    });
    expect(readFake(fleet, "pages.json").pages[0]).toMatchObject({
      target: "app-oncall",
      severity: "critical",
      text: "checkout down",
    });
  });
});
