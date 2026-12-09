import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkoutArm, resolveArms } from "./arms.ts";
import { loadEvals, type Evals } from "./evals.ts";
import { exporterFromEnv, exportReport, type Exporter } from "./exporter.ts";
import { planEvals, type Plan } from "./plan.ts";
import { buildReport } from "./report.ts";
import { cleanStore, drive, EvalStore, stagePlan } from "./store.ts";
import { readUsage } from "./telemetry.ts";

const thurstackRoot = resolve(import.meta.dirname, "../../..");
const hour = 3_600_000;

const usage = `Usage:
  node evals/runner/src/cli.ts --dry-run --harness <a,b> [options]
  node evals/runner/src/cli.ts --spend --harness <a,b> --baseline-host <place> [options]
  node evals/runner/src/cli.ts report --store <dir> [--telemetry <otlp.jsonl>]
  node evals/runner/src/cli.ts clean --store <dir>

Options:
  --only <name>            a routing case id, a scenario name, routing or scenarios; repeatable
  --ref <git ref>          an arm with the skills from this ref; repeat for A/B (default this checkout)
  --repeat <k>             run every case k times per arm (default 1)
  --no-baseline            leave out the baseline arm without thurstack
  --host <place>           where the runs with thurstack go (default local)
  --baseline-host <place>  where the baselines go: a place where thurstack is not installed
  --grader-harness <name>  the graders' harness (default the first --harness)
  --store <dir>            a new folder for the eval store (default a temporary folder)
  --parallel <n>           runs open at once under --spend (default 2)
  --hours <n>              stop waiting for results after this long (default 6)
  --telemetry <file>       OTLP JSON lines to read cost and turns from
  --keep                   keep the dry run's store

Environment:
  THURSTACK_EVAL_EXPORTER  none (default), langfuse, or the path of an exporter module;
                           langfuse reads LANGFUSE_HOST, LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY`;

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}

async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      spend: { type: "boolean" },
      keep: { type: "boolean" },
      harness: { type: "string" },
      only: { type: "string", multiple: true },
      ref: { type: "string", multiple: true },
      repeat: { type: "string", default: "1" },
      "no-baseline": { type: "boolean" },
      host: { type: "string", default: "local" },
      "baseline-host": { type: "string" },
      "grader-harness": { type: "string" },
      store: { type: "string" },
      parallel: { type: "string", default: "2" },
      hours: { type: "string", default: "6" },
      telemetry: { type: "string" },
      help: { type: "boolean" },
    },
  });
  const [command] = positionals;
  if (values.help) return console.log(usage);
  if (command === "clean") return cleanStore(new EvalStore(requireStore(values.store)));
  if (command && command !== "report") throw new Error(`unknown command "${command}"\n\n${usage}`);
  if (!command && values.spend === values["dry-run"]) {
    throw new Error(`give --dry-run to plan, or --spend to run real agents\n\n${usage}`);
  }
  const exporter = values["dry-run"] ? undefined : await exporterFromEnv(process.env);
  if (command === "report") {
    return report(requireStore(values.store), values.telemetry, exporter);
  }

  const harnesses = (values.harness ?? "").split(",").filter(Boolean);
  if (harnesses.length === 0)
    throw new Error(`--${values.spend ? "spend" : "dry-run"} needs --harness`);
  const evals = loadEvals(thurstackRoot);
  if (evals.problems.length > 0) {
    throw new Error(evals.problems.map((p) => `${p.file}: ${p.message}`).join("\n"));
  }
  const storeRoot = resolve(
    values.store ?? join(tmpdir(), `thurstack-eval-${randomBytes(4).toString("hex")}`),
  );
  const plan = planEvals(evals, {
    root: thurstackRoot,
    store: storeRoot,
    harnesses,
    host: values.host,
    baselineHost: values["baseline-host"] ?? values.host,
    graderHarness: values["grader-harness"] ?? harnesses[0]!,
    only: values.only ?? [],
    arms: values.ref ? resolveArms(thurstackRoot, values.ref) : [checkoutArm(thurstackRoot)],
    repeat: Number(values.repeat),
    baseline: !values["no-baseline"],
  });
  if (values.spend && plan.tasks.some((task) => task.baseline) && !values["baseline-host"]) {
    throw new Error(
      "--spend with scenarios needs --baseline-host, a place where thurstack is not installed",
    );
  }

  const store = EvalStore.create(storeRoot, values.spend ? "agents" : "fake");
  stagePlan(store, plan, evals, thurstackRoot);
  writeFileSync(join(storeRoot, "plan.json"), JSON.stringify(plan, null, 2));
  if (values["dry-run"]) {
    console.log(describePlan(plan, storeRoot, values.keep === true));
    if (!values.keep) rmSync(storeRoot, { recursive: true, force: true });
    return;
  }
  await spend(
    store,
    plan,
    evals,
    Number(values.parallel),
    Number(values.hours),
    values.telemetry,
    exporter,
  );
}

async function spend(
  store: EvalStore,
  plan: Plan,
  evals: Evals,
  parallel: number,
  hours: number,
  telemetry: string | undefined,
  exporter: Exporter | undefined,
): Promise<void> {
  const up = store.up();
  try {
    const deadline = Date.now() + hours * hour;
    const options = { parallel, waitMs: 60_000, deadline };
    const unfinished = [
      ...drive(
        store,
        plan.tasks.map((task) => task.name),
        options,
      ),
      ...drive(
        store,
        plan.graders.map((grader) => grader.name),
        options,
      ),
    ];
    if (unfinished.length > 0)
      console.error(`no result before the deadline: ${unfinished.join(", ")}`);
  } finally {
    up.kill();
  }
  await writeReport(store.root, plan, evals, telemetry, exporter);
}

async function report(
  storeRoot: string,
  telemetry: string | undefined,
  exporter: Exporter | undefined,
): Promise<void> {
  const plan = JSON.parse(readFileSync(join(storeRoot, "plan.json"), "utf8")) as Plan;
  await writeReport(storeRoot, plan, loadEvals(thurstackRoot), telemetry, exporter);
}

async function writeReport(
  storeRoot: string,
  plan: Plan,
  evals: Evals,
  telemetry: string | undefined,
  exporter: Exporter | undefined,
): Promise<void> {
  const usage = telemetry ? readUsage(readFileSync(telemetry, "utf8")) : new Map();
  const built = buildReport(plan, evals, new EvalStore(storeRoot).tasks(), usage);
  writeFileSync(join(storeRoot, "report.md"), built.markdown);
  writeFileSync(join(storeRoot, "report.json"), `${JSON.stringify(built.json, null, 2)}\n`);
  console.log(built.markdown);
  console.log(`report.md and report.json are in ${storeRoot}.`);
  console.log(
    `Fleet keeps the sessions; \`node evals/runner/src/cli.ts clean --store ${storeRoot}\` ends them.`,
  );
  if (!exporter) return;
  for (const { name, url } of await exportReport(exporter, plan, evals, built)) {
    console.log(`Exported experiment ${name}${url ? `: ${url}` : ""}`);
  }
}

function describePlan(plan: Plan, storeRoot: string, kept: boolean): string {
  const count = (kind: string) => plan.tasks.filter((task) => task.kind === kind).length;
  const all = [...plan.tasks, ...plan.graders];
  const host = new Map(plan.configs.map((config) => [config.name, config.host]));
  const lines = [
    `${all.length} agent runs: ${count("routing")} routing, ${count("scenario")} scenario, ${plan.graders.length} grader${plan.graders.length === 1 ? "" : "s"}.`,
    "",
    "| Task | Kind | Harness | Config (host) | Fixture | Outputs |",
    "| --- | --- | --- | --- | --- | --- |",
    ...all.map(
      (task) =>
        `| ${task.name} | ${task.kind}${task.baseline ? " baseline" : ""} | ${task.harness} | ${task.config} (${host.get(task.config)}) | ${task.fixture ?? ""} | ${Object.keys(task.outputs).join(", ")} |`,
    ),
  ];
  if (plan.skipped.length > 0) {
    lines.push(
      "",
      "Not run:",
      "",
      ...plan.skipped.map((s) => `- ${s.case}${s.run ? ` ${s.run}` : ""}: ${s.reason}`),
    );
  }
  lines.push(
    "",
    "Nothing was dispatched.",
    kept
      ? `The store, with every Task, brief and workspace, is in ${storeRoot}.`
      : "The store was deleted; give --keep to look at the Tasks, briefs and workspaces.",
  );
  return lines.join("\n");
}

function requireStore(store: string | undefined): string {
  if (!store || !existsSync(join(store, "fleet.toml")))
    throw new Error("give --store <dir> of an eval store");
  return resolve(store);
}
