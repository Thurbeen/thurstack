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
import { HEAD1, HEAD2, change } from "./objects.ts";

const FLEET = process.env.FLEET_BIN;
const PLUGIN = resolve(import.meta.dirname, "../src/plugin.ts");

if (!FLEET && process.env.FLEET_E2E_REQUIRED) {
  throw new Error("FLEET_E2E_REQUIRED is set but FLEET_BIN is not");
}

class Fleet {
  root = mkdtempSync(join(tmpdir(), "thurstack-e2e-"));
  config = join(this.root, "fleet.toml");
  listing = join(this.root, "listing");
  forge = join(this.root, "forge");

  constructor() {
    mkdirSync(this.listing);
    mkdirSync(this.forge);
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
        'passEnv = ["THURSTACK_FAKE_FORGE_DIR"]',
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
    for (const kind of ["ReviewSource", "Review"]) this.skipWaits(kind);
    this.letSessionsRest();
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
      review: { engine: "thurview", approveAt: 5 },
      ...spec,
    },
  });
}

describe.skipIf(!FLEET)("the plugin under a real fleet", { timeout: 120_000 }, () => {
  it("is registered with its kinds", () => {
    const fleet = new Fleet();
    expect(JSON.parse(fleet.run("list", "plugins", "--json"))).toEqual([
      { available: true, kinds: ["ReviewSource", "Review"], name: "thurstack", protocol: 1 },
    ]);
    expect(() => applySource(fleet, { review: { engine: "nope" } })).toThrow(/JSON Schema/);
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
});
