import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadEvals } from "../src/evals.ts";
import { label, planEvals } from "../src/plan.ts";
import { buildReport } from "../src/report.ts";
import { drive, EvalStore, stagePlan } from "../src/store.ts";

const FLEET = process.env.FLEET_BIN;
const root = resolve(import.meta.dirname, "../../..");
const cli = join(root, "evals/runner/src/cli.ts");

if (!FLEET && process.env.FLEET_E2E_REQUIRED) {
  throw new Error("FLEET_E2E_REQUIRED is set but FLEET_BIN is not");
}

type Json = Record<string, any>;

function home(): Record<string, string> {
  const dir = mkdtempSync(join(tmpdir(), "thurstack-eval-home-"));
  return {
    PATH: process.env.PATH ?? "",
    HOME: dir,
    XDG_CONFIG_HOME: join(dir, "config"),
    XDG_DATA_HOME: join(dir, "data"),
    XDG_STATE_HOME: join(dir, "state"),
    FLEET_BIN: FLEET ?? "fleet",
  };
}

function fleet(store: string, env: Record<string, string>, ...args: string[]): string {
  const result = spawnSync(FLEET!, ["--config", join(store, "fleet.toml"), ...args], {
    env,
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(`fleet ${args.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

describe.skipIf(!FLEET)("the eval runner under a real fleet", { timeout: 300_000 }, () => {
  it("plans a dry run into a throwaway store and dispatches nothing", () => {
    const env = home();
    const store = join(env.HOME!, "store");
    const result = spawnSync(
      process.execPath,
      [cli, "--dry-run", "--keep", "--store", store, "--harness", "claude-code,codex"]
        .concat(["--grader-harness", "codex", "--only", "pub-build", "--only", "unslop"])
        .concat(["--only", "setup"]),
      { env, encoding: "utf8" },
    );
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("7 agent runs: 2 routing, 4 scenario, 1 grader");
    expect(result.stdout).toContain("Nothing was dispatched.");
    expect(result.stdout).toContain("| g-unslop | grader | codex | eval-codex (local) |");
    expect(result.stdout).toContain("- setup: the fixture is a fresh container");

    const tasks = JSON.parse(fleet(store, env, "list", "tasks", "--json")) as Json[];
    const byName = new Map(tasks.map((task) => [task.metadata.name, task]));
    expect([...byName.keys()].sort()).toEqual([
      "g-unslop",
      "r-pub-build-claude-code",
      "r-pub-build-codex",
      "s-unslop-session-claude-code",
      "s-unslop-session-claude-code-base",
      "s-unslop-session-codex",
      "s-unslop-session-codex-base",
    ]);
    for (const task of tasks) {
      expect(task.spec.dispatch).toBe(false);
      expect(task.status?.phase ?? "Pending").toBe("Pending");
    }

    const routing = byName.get("r-pub-build-codex")!;
    expect(routing.metadata.labels[label.kind]).toBe("routing");
    expect(routing.spec.configRef).toEqual({ name: "eval-codex" });
    expect(routing.spec.brief).toContain(
      "> Add a `--json` flag to the export command and open a change.",
    );
    const routingDir = new URL(routing.spec.workspace[0]).pathname;
    expect(existsSync(join(routingDir, ".agents/skills/thurstack/SKILL.md"))).toBe(true);

    const run = byName.get("s-unslop-session-codex")!;
    const base = byName.get("s-unslop-session-codex-base")!;
    expect(run.metadata.labels[label.baseline]).toBe("false");
    expect(base.metadata.labels[label.baseline]).toBe("true");
    expect(
      existsSync(join(new URL(run.spec.workspace[0]).pathname, ".claude/skills/unslop/SKILL.md")),
    ).toBe(true);
    expect(existsSync(join(new URL(base.spec.workspace[0]).pathname, ".claude"))).toBe(false);

    const grader = byName.get("g-unslop")!;
    expect(grader.spec.workspace).toEqual([`file://${join(store, "runs")}`]);
    expect(grader.spec.outputs).toEqual({ grades: { type: "array", required: true } });
    for (const name of byName.keys()) {
      if (name.startsWith("s-")) expect(grader.spec.brief).toContain(`\`${name}\``);
    }

    const configs = JSON.parse(fleet(store, env, "list", "taskconfigs", "--json")) as Json[];
    const config = (name: string) => configs.find((c) => c.metadata.name === name)!.spec;
    expect(config("eval-codex")).toEqual({
      harness: "codex",
      host: "local",
      env: { FLEET_CONFIG: join(store, "fleet.toml") },
    });
    expect(config("eval-codex-base").host).toBe("local");
  });

  it("refuses to spend without a harness list and a baseline place", () => {
    const env = home();
    const spend = (...args: string[]) =>
      spawnSync(process.execPath, [cli, "--spend", ...args], { env, encoding: "utf8" });
    expect(spend().stderr).toContain("--spend needs --harness");
    expect(spend("--harness", "codex").stderr).toContain(
      "--spend with scenarios needs --baseline-host, a place where thurstack is not installed",
    );
    expect(
      spawnSync(process.execPath, [cli, "--harness", "codex"], { env, encoding: "utf8" }).stderr,
    ).toContain("give --dry-run to plan, or --spend to run real agents");
  });

  it("drives the runs, then the grader, and reports from their results", () => {
    const env = home();
    const saved = { ...process.env };
    Object.assign(process.env, env);
    try {
      const evals = loadEvals(root);
      const storeRoot = join(env.HOME!, "store");
      const plan = planEvals(evals, {
        root,
        store: storeRoot,
        harnesses: ["codex"],
        host: "local",
        baselineHost: "local",
        graderHarness: "codex",
        only: ["pub-push", "unslop"],
      });
      const store = EvalStore.create(storeRoot, "fake");
      stagePlan(store, plan, evals, root);

      const rubric = evals.scenarios.find((s) => s.name === "unslop")!.rubric;
      const play = () => {
        store.fleet("reconcile");
        const state = join(storeRoot, "fake/state.json");
        if (existsSync(state)) {
          const fake = JSON.parse(readFileSync(state, "utf8"));
          for (const session of Object.values<Json>(fake.sessions ?? {})) session.atRest = true;
          writeFileSync(state, JSON.stringify(fake));
        }
        store.fleet("reconcile");
        for (const [name, record] of store.tasks()) {
          if (record.phase !== "Briefed" || record.result) continue;
          const task = JSON.parse(store.fleet("get", "task", name));
          const generation = String(task.status.brief.generation);
          const output = name.startsWith("r-")
            ? 'picked="skill:publish"'
            : name.startsWith("g-")
              ? `grades=${JSON.stringify(
                  plan.tasks.flatMap((run) =>
                    rubric.map((r) => ({
                      run: run.name,
                      item: r.item,
                      pass: !run.baseline,
                      evidence: "seen",
                    })),
                  ),
                )}`
              : undefined;
          store.fleet(
            "result",
            name,
            "--generation",
            generation,
            "--outcome",
            "shipped",
            ...(output ? ["--output", output] : []),
          );
        }
        store.fleet("reconcile");
      };

      const options = { parallel: 2, waitMs: 200, deadline: Date.now() + 240_000, tick: play };
      expect(
        drive(
          store,
          plan.tasks.map((t) => t.name),
          options,
        ),
      ).toEqual([]);
      expect(store.tasks().get("g-unslop")?.result).toBeUndefined();
      expect(
        drive(
          store,
          plan.graders.map((g) => g.name),
          options,
        ),
      ).toEqual([]);

      const report = buildReport(plan, evals, store.tasks(), new Map());
      expect(report.rows.map((row) => [row.task, row.status])).toEqual([
        ["r-pub-push-codex", "pass"],
        ["s-unslop-session-codex", "pass"],
        ["s-unslop-session-codex-base", "fail"],
      ]);
    } finally {
      process.env = saved;
    }
  });
});
