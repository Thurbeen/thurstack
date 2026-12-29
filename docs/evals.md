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
- Every `fleet declare --json` payload is valid JSON; one that does not parse and holds a
  `<placeholder>` is skipped. Every declared Artifact has an `id` of letters, digits, `.`, `_` and
  `-`, a `title` that is not blank and an integer `revision` from 1. Its `type`, when given, is one
  of `plan`, `design`, `doc`, `report`. Its `renders`, when given, is a list of objects that each
  have a `url`. A Comment with `resolves` names its `thread`.
- thurstack's own docs rules: every name under `docs/` is
  lowercase kebab-case with no version or date (a folder's `README.md` aside); every SVG
  parses as XML, has a `viewBox` and a `prefers-color-scheme` rule, and embeds no raster over
  4 KB; every SVG under `docs/` is linked from a markdown file.
- The logo rules, once a file is under `brand/`: the folder holds the eleven files of the
  logo family, a `README.md` and nothing else; each SVG parses, has a `viewBox`, is drawn for
  one ground in place of a `prefers-color-scheme` rule, loads nothing from outside itself and
  moves only under `@media (prefers-reduced-motion:no-preference)`; an animated file hides its
  `lit`, `turn` and `pulse` overlays at rest; the root `README.md` opens with the logo, its
  four sources in order.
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
  `*.cost.usage` metrics, turns count the `*api_request` events.

```sh
pnpm eval --dry-run --harness claude,codex --only unslop --keep
pnpm eval --spend --harness claude,codex --baseline-host mux/clean
pnpm eval report --store <dir> --telemetry otlp.jsonl
pnpm eval clean --store <dir>
```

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
