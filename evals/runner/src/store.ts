import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { skillsSource } from "./arms.ts";
import type { Evals } from "./evals.ts";
import { runFolder, type Plan, type PlannedTask } from "./plan.ts";
import type { TaskRecord } from "./report.ts";
import { prepareRun } from "./workspace.ts";

export type Runtime = "fake" | "agents";

type Manifest = {
  apiVersion: string;
  kind: string;
  metadata: { name: string; labels?: Record<string, string> };
  spec: Record<string, unknown>;
};
type Listed = {
  metadata: { name: string };
  status?: { phase?: string; result?: TaskRecord["result"] };
};

const fleetProgram = process.env.FLEET_BIN ?? "fleet";
const noMatch = 7;

export class EvalStore {
  readonly root: string;
  readonly config: string;

  constructor(root: string) {
    this.root = root;
    this.config = join(root, "fleet.toml");
  }

  static create(root: string, runtime: Runtime): EvalStore {
    if (existsSync(root) && readdirSync(root).length > 0) {
      throw new Error(`${root} is not empty: give a new folder for the eval store`);
    }
    mkdirSync(root, { recursive: true });
    const store = new EvalStore(root);
    writeFileSync(store.config, configText(runtime));
    store.fleet("init");
    return store;
  }

  fleet(...args: string[]): string {
    const result = spawnSync(fleetProgram, ["--config", this.config, ...args], {
      cwd: this.root,
      encoding: "utf8",
      timeout: 120_000,
    });
    if (result.status !== 0) {
      throw new Error(`fleet ${args.join(" ")}: ${result.stderr || result.stdout || result.error}`);
    }
    return result.stdout;
  }

  apply(objects: Manifest[]): void {
    const path = join(this.root, "apply.json");
    writeFileSync(path, JSON.stringify(objects));
    this.fleet("apply", "-f", path);
  }

  tasks(): Map<string, TaskRecord> {
    const listed = JSON.parse(this.fleet("list", "tasks", "--json")) as
      Listed[] | { items: Listed[] };
    const items = Array.isArray(listed) ? listed : listed.items;
    return new Map(
      items.map((task) => [
        task.metadata.name,
        {
          ...(task.status?.phase ? { phase: task.status.phase } : {}),
          ...(task.status?.result ? { result: task.status.result } : {}),
        },
      ]),
    );
  }

  waitForResult(after: number, timeoutMs: number): number {
    const result = spawnSync(
      fleetProgram,
      [
        "--config",
        this.config,
        "event",
        "wait",
        "--board",
        "fleet",
        "--type",
        "fleet.task.result",
        "--after",
        String(after),
        "--timeout-ms",
        String(timeoutMs),
        "--json",
      ],
      { cwd: this.root, encoding: "utf8", timeout: timeoutMs + 60_000 },
    );
    if (result.status === noMatch) return after;
    if (result.status !== 0) throw new Error(`fleet event wait: ${result.stderr}`);
    const events = JSON.parse(result.stdout) as { seq: number }[];
    return Math.max(after, ...events.map((event) => event.seq));
  }

  up(): ChildProcess {
    const log = openSync(join(this.root, "fleet-up.log"), "a");
    return spawn(fleetProgram, ["--config", this.config, "up"], {
      cwd: this.root,
      stdio: ["ignore", log, log],
    });
  }
}

export function stagePlan(store: EvalStore, plan: Plan, evals: Evals, thurstackRoot: string): void {
  store.apply(
    plan.configs.map(({ name, harness, host }) => ({
      apiVersion: "fleet/v1alpha1",
      kind: "TaskConfig",
      metadata: { name },
      spec: { harness, host, env: { FLEET_CONFIG: store.config } },
    })),
  );
  const runs = join(store.root, "runs");
  const sources = new Map(
    plan.arms.map((arm) => [arm.id, skillsSource(thurstackRoot, arm, store.root)]),
  );
  mkdirSync(join(store.root, "manifests"), { recursive: true });
  const manifests = [
    ...plan.tasks.map((task) => {
      const prepared = prepareRun({
        fixtures: evals.fixtures,
        fixture: task.fixture,
        dir: runFolder(store.root, task.name),
        skillsFrom: task.skills ? sources.get(task.arm) : undefined,
      });
      return taskManifest(task, prepared.workspace, prepared.env);
    }),
    ...plan.graders.map((grader) => taskManifest(grader, runs, {})),
  ];
  for (const manifest of manifests) {
    writeFileSync(manifestPath(store, manifest.metadata.name), JSON.stringify(manifest, null, 2));
  }
  store.apply(manifests);
}

export type DriveOptions = {
  parallel: number;
  waitMs: number;
  deadline: number;
  tick?: () => void;
};

export function drive(store: EvalStore, names: string[], options: DriveOptions): string[] {
  const pending = [...names];
  const open = new Set<string>();
  let cursor = 0;
  while ((pending.length > 0 || open.size > 0) && Date.now() <= options.deadline) {
    while (open.size < options.parallel && pending.length > 0) {
      const name = pending.shift()!;
      dispatch(store, name);
      open.add(name);
    }
    options.tick?.();
    cursor = store.waitForResult(cursor, options.waitMs);
    const records = store.tasks();
    for (const name of open) {
      const record = records.get(name);
      if (record?.result || record?.phase === "Stalled") open.delete(name);
    }
    if (Date.now() > options.deadline) break;
  }
  return [...open, ...pending];
}

export function cleanStore(store: EvalStore, attempts = 30): void {
  for (const name of store.tasks().keys()) store.fleet("delete", "task", name);
  for (let attempt = 0; attempt < attempts && store.tasks().size > 0; attempt++) {
    store.fleet("reconcile");
  }
  if (store.tasks().size > 0) {
    throw new Error(`Tasks are still releasing; run this again, then delete ${store.root}`);
  }
  rmSync(store.root, { recursive: true, force: true });
}

function dispatch(store: EvalStore, name: string): void {
  const manifest = JSON.parse(readFileSync(manifestPath(store, name), "utf8")) as Manifest;
  manifest.spec.dispatch = true;
  store.apply([manifest]);
}

function taskManifest(task: PlannedTask, workspace: string, env: Record<string, string>): Manifest {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "Task",
    metadata: { name: task.name, labels: task.labels },
    spec: {
      configRef: { name: task.config },
      brief: task.brief,
      workspace: [`file://${workspace}`],
      dispatch: false,
      outputs: task.outputs,
      ...(Object.keys(env).length > 0 ? { env } : {}),
    },
  };
}

function manifestPath(store: EvalStore, name: string): string {
  return join(store.root, "manifests", `${name}.json`);
}

function configText(runtime: Runtime): string {
  const lines = ["version = 1", "", "[data]", 'dir = "data"', ""];
  if (runtime === "fake")
    return [...lines, "[runtime]", 'kind = "fake"', 'dir = "fake"', ""].join("\n");
  return [
    ...lines,
    "[runtimes.mux]",
    'program = "runtime-mux"',
    "callTimeoutMs = 10000",
    `keyPrefix = "thurstack-eval-${randomBytes(4).toString("hex")}"`,
    "",
  ].join("\n");
}
