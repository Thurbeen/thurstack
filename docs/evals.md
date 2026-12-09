# Evals and checks

Three tiers. The static checks below run on every commit, in CI too. The routing cases in
[evals/routing.md](../evals/routing.md) and the scenarios in [evals/scenarios](../evals/scenarios)
run real agents through the [runner](#the-runner), driven by the
[eval playbook](../skills/thurstack/playbooks/eval.md).

## Static checks

`pnpm static` runs the static tier of the evals on every commit, in CI too:

- `SKILL.md` frontmatter follows the Agent Skills spec: the name matches its directory and the
  name format, the description is 1-1024 characters, and no field outside the spec appears.
- Relative links in markdown resolve, and links inside a skill stay inside that skill.
- The vocabulary rule: no vendor name outside the allowlisted folders. The vendor list and the
  allowlist live in [`evals/static/vocabulary.json`](../evals/static/vocabulary.json).
- Every playbook's frontmatter matches the schema; its stage ids, gates and `on_reject` targets
  agree; every person gate names an approval class; every stage has a body section; and every
  skill a stage names exists under `skills/` or is listed in
  [`evals/static/pending-skills.json`](../evals/static/pending-skills.json), the skills a later pull
  request adds. A pending skill that exists is reported, so the list only shrinks.
- No word from unslop's [word list](../skills/unslop/references/words.md) appears in the skills,
  `docs/`, the README or `AGENTS.md`, outside code.
- Every `fleet result` command names a Fleet outcome (`shipped`, `stuck`, `failed`,
  `not-applicable`) and a `--generation`, and every declared Question id has the form
  `gate-<gate id>-g<generation>`.
- thurstack's own docs rules: every name under `docs/` is
  lowercase kebab-case with no version or date (a folder's `README.md` aside); every SVG
  parses as XML, has a `viewBox` and a `prefers-color-scheme` rule, and embeds no raster over
  4 KB; every SVG under `docs/` is linked from a markdown file.
- The example ad-hoc playbooks under `skills/thurstack/references/ad-hoc/` pass the same
  playbook checks. `node evals/static/src/cli.ts --playbook <file>` checks any one playbook, for
  example one the router wrote for ad-hoc work.
- Every routing case, scenario and fixture parses the way the runner reads it: the case
  columns and its `playbook:`/`skill:` targets, which must exist with the stage named; a
  scenario's sections, its fixture links and its rubric; a fixture's `Build` or `Input`
  section. A scenario the runner cannot run says why on a `Manual:` line.

```sh
pnpm install
pnpm check        # type-check, format, static checks, tests
```

Node 22.20 or later and pnpm are required.

## The runner

`evals/runner` runs the routing and scenario tiers against a throwaway Fleet store, so nothing
reaches the Fleet store a person works in.

```text
routing.md ─┐                  ┌─ r-<case>-<harness>          (this checkout's skills)
scenarios/ ─┼─► plan ─► store ─┼─ s-<scenario>-<run>-<harness> (skills) ┐
fixtures/  ─┘   (dry run       ├─ s-…-<harness>-base           (none)  ├─► g-<scenario> grades
                 stops here)   └─ TaskConfig eval-<harness>[-base]      ┘   the rubric
                                            │
                     report.md + report.json ◄─ results, grades, OTLP cost and turns
```

- **Routing.** One Task per case and harness. The brief asks for the pick only, recorded as
  the `picked` output; the runner compares it with the case's target, or its `instead` when
  the case must not trigger.
- **Scenarios.** One Task per run and harness with this checkout's skills, and the same run
  as a baseline without them on `--baseline-host`. A scenario with a Brief section has a
  session run, plus a Fleet run with the preamble and outputs its Fixture section names; a
  Runs table gives one run per row. A run whose `Setup` cell asks for a step between
  sessions, or a scenario with a `Manual:` line, is listed as not run, with the reason.
- **Grading.** One grader Task per scenario reads the scenario, the fixture and every run's
  folder, and records `grades`, one per run and rubric item. Nothing grades itself.
- **Workspaces.** Each run gets its own folder under `<store>/runs/<task>/`: the fixture's
  checkout in `repo/`, and, for a fixture with `Forge: stub`, a bare `origin.git`, a `gh`
  stand-in ([`forge-stub.ts`](../evals/runner/src/forge-stub.ts)) first on the `PATH`, and
  `forge-calls.log`. The skills go to `repo/.agents/skills/` and `repo/.claude/skills/`,
  hidden from `git status`.
- **Cost and turns.** The runs export their own telemetry when Fleet exports it, tagged
  `fleet.task=<Task>`. Give the collector's OTLP JSON lines with `--telemetry`: cost sums the
  `*.cost.usage` metrics, turns count the `*api_request` events, and the `model` attribute of
  those events names the models.
- **Per-item results.** Every run gets one result per rubric item (or `pick` for a routing
  case), with the grader's evidence, plus its pick, cost and turns, in `report.json`.

```sh
pnpm eval --dry-run --harness claude,codex --only unslop --keep
pnpm eval --spend --harness claude,codex --baseline-host mux/clean
pnpm eval report --store <dir> --telemetry otlp.jsonl
pnpm eval clean --store <dir>
```

### A/B by version

An arm is one version of the skills. By default there are two: this checkout's skills, and the
baseline without them. `--ref` makes one arm per git ref instead, named `a`, `b` and so on:

```sh
pnpm eval --spend --harness claude --ref main --ref my-branch --repeat 3 --no-baseline
```

- Only the skills change between arms. Each arm's `skills/` folder comes from `git archive` of
  its ref, into `<store>/arms/<arm>/`; the routing cases, scenarios, fixtures and rubrics come
  from this checkout for every arm.
- `--repeat k` runs every case k times per arm. Task names gain `-<arm>` when there are several
  arms, `-base` for the baseline and `-r<n>` when k > 1. One grader
  per scenario grades every run without being told which arm it came from.
- `--no-baseline` leaves the baseline out; without it the baseline is one more arm, and
  `--spend` needs `--baseline-host` for it.
- `report.json` records each arm's ref, commit and the git tree hash of every skill folder at
  that commit, so a report says which skills it measured. The default arm, this checkout, is
  marked `dirty` when `skills/` has changes HEAD does not hold.
- `report.md` opens with the A/B table: per case, run, harness and rubric item, the pass rate
  of each arm over its graded runs, and how the first two arms differ. With k runs per arm a
  difference is within noise when Fisher's exact test (two-sided) gives p ≥ 0.05; it takes
  k ≥ 4 for a 0 of k against k of k to pass that bar, so pick k from the difference you want
  to see.

```text
| Case | Run | Harness | Item | a: main | b: my-branch | Difference |
| --- | --- | --- | --- | --- | --- | --- |
| publish | auto | claude | Four headings in order | 0/3 | 3/3 | within noise (p=0.10) |
```

### Exporters

The report always lands in `report.md` and `report.json`. An exporter also sends it to an
experiment tracker. None is on by default, and only the environment selects one:

| `THURSTACK_EVAL_EXPORTER` | What happens |
| --- | --- |
| unset or `none` | Nothing beyond the report files. |
| `langfuse` | The [Langfuse exporter](../evals/runner/src/exporters/langfuse.ts), one example. It needs `LANGFUSE_HOST`, `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY`, and fails before anything runs when one is missing. |
| a path to a `.ts` or `.js` module | That module's default export, called with the environment, returns the exporter. |

The runner calls the exporter after it writes the report, with `--spend` and with `report`,
through the interface in [`exporter.ts`](../evals/runner/src/exporter.ts):

```text
dataset({ name, items })            once: every case and run, its input and what it expects
experiment(experiment, records)     once per arm and harness; returns a URL to print
  experiment: name, arm, ref, commit, harness, models, skills (folder hashes)
  records:    one per run: dataset item, Task, repeat, outcome, output, scores
  scores:     each rubric item or the pick as boolean 1/0, cost and turns as numbers
```

To plug another tracker, write a module that default-exports
`(env) => ({ dataset, experiment })`, read its settings from `env` and throw when one is
missing, then point `THURSTACK_EVAL_EXPORTER` at it. The
[stub exporter](../evals/runner/test/stub-exporter.ts) the tests use is a complete example.

The dry run builds every fixture and workspace, applies every TaskConfig and Task with
`dispatch: false` to a store on Fleet's fake runtime, prints the plan and dispatches nothing.
CI runs it end to end, with the parsers' tests. `--spend` runs real agents, so it costs money
and needs each harness's login: it is the `spend` approval class, and nothing runs it on its
own. It starts `fleet up` for the store, dispatches `--parallel` runs at a time, then the
graders, and writes the report into the store. Fleet keeps the sessions until `clean`.

### Fixture files

A fixture is prose for the grader plus a `Build` section the runner replays, or an `Input`
section that a brief quotes where it says `{{input}}`:

```text
## Build

- Base: [pantry-app](pantry-app.md)     another fixture to build first
- Forge: stub                            bare origin and the gh stand-in
- Check: `make check`                    the stand-in's required check
- Registry: blocked                      npm_config_registry points nowhere
- Methods: rebase                        the merge methods the stand-in allows (squash)
- Checks: blocked                        the required check never starts; only --admin merges

### main: feat: keep item history       one commit: <branch>: <message>

~~~~file pantry/history.py               the whole file; `#!` makes it executable
~~~~patch                                a diff for git apply
~~~~delete src/export                    remove a path
~~~~binary docs/diagram.png 215040       a PNG-signed filler of that size
```

The last commit's branch is the one checked out.
