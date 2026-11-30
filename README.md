# thurstack

A software-factory skill set for coding agents, built for the Fleet orchestrator and neutral about
everything else: the agent harness, the forge, the ticket tracker and the monitoring stack.

> Status: under construction. The evals beyond the static tier and the vendor adapters for the
> tracker, platform, alerts and paging ports land in the pull requests that follow.

A project that uses thurstack adds no file to its repository. The one exception is a verification
skill, and only when the team asks for one (see [Verification skill](#verification-skill)).

## Install

One command installs every skill for every supported harness, from a single copy:

```sh
npx skills add Thurbeen/thurstack --global --skill '*' \
  --agent claude-code codex cursor gemini-cli opencode github-copilot --yes
```

It uses the [`skills` CLI](https://github.com/vercel-labs/skills). Keep `--global`: without it the
CLI installs into the current project, which would add files to that repository.

```text
~/.agents/skills/<skill>/        the one copy: Codex, Cursor, Gemini CLI, OpenCode, Copilot
~/.claude/skills/<skill>  ──►    symlink to the copy above: Claude Code
```

| Harness     | `--agent`        | Reads skills from                      |
| ----------- | ---------------- | -------------------------------------- |
| Claude Code | `claude-code`    | `~/.claude/skills` (symlink)           |
| Codex       | `codex`          | `~/.agents/skills`                     |
| Cursor      | `cursor`         | `~/.agents/skills`                     |
| Gemini CLI  | `gemini-cli`     | `~/.agents/skills`                     |
| OpenCode    | `opencode`       | `~/.agents/skills`                     |
| Copilot     | `github-copilot` | `~/.agents/skills`                     |

Without `--agent`, the CLI links the harnesses it detects, or every harness it knows when it
detects none; it still writes one copy. To pin a release, add the tag:
`npx skills add Thurbeen/thurstack@v1.2.3 …`. Update with `npx skills update --global`.

## Skills layout

Every skill follows the [Agent Skills](https://agentskills.io/specification) format:

```text
skills/<name>/
  SKILL.md           frontmatter (name, description, optional license, compatibility,
                     metadata, allowed-tools) and the instructions
  references/        optional: files SKILL.md links to, read only when needed
```

| Skill | What it does |
| --- | --- |
| [thurstack](skills/thurstack/SKILL.md) | The router: picks a playbook, resolves the settings, runs the stages. |
| [refine](skills/refine/SKILL.md) | Request to decisions, acceptance criteria and a plan; rulings over questions. |
| [build](skills/build/SKILL.md) | Failing end-to-end test first, fan-out, proof with evidence, `Solution:` notes. |
| [publish](skills/publish/SKILL.md) | Committed work to a merged change: rebase, detected gate, docs, artefact-first draft, review, ready and merge. |
| [review](skills/review/SKILL.md) | Architecture-first review with a confidence and a verdict; inline by default, posted or its own Task on request. |
| [monitor](skills/monitor/SKILL.md) | Live signals for a scope or a release to a healthy, degraded or broken verdict. |
| [triage](skills/triage/SKILL.md) | Groups alerts, assesses severity, decides ignore, ticket or incident. |
| [diagnose](skills/diagnose/SKILL.md) | Root cause from signals, changes and deploys; read-only. |
| [remediate](skills/remediate/SKILL.md) | A diagnosis to a reviewed change. |
| [postmortem](skills/postmortem/SKILL.md) | Blameless write-up; each action becomes a Finding. |
| [create-verification-skill](skills/create-verification-skill/SKILL.md) | Writes or maintains a project's `verify-<app>` skill, proven end to end; on request only. |
| [figure-it-out](skills/figure-it-out/SKILL.md) | The fallback when no playbook fits: writes an ad-hoc playbook, runs each unit as a hypothesis. |
| [fleet-worker](skills/fleet-worker/SKILL.md) | The Fleet contract: brief, declarations, gate Questions, inbox, forge, merge, child Tasks, result. |
| [unslop](skills/unslop/SKILL.md) | Rewrites agent text to plain, factual prose; rules with stable ids. |
| [principles](skills/principles/SKILL.md) | The 27 standing rules, one reference file each. |

Skills name ports ("the forge", "the tracker"), never vendors. Vendor names are allowed only in
`skills/*/references/{forge,harness,engines}/` and `plugin/src/adapters/`.

## Playbooks

A playbook is the plan for one kind of work. The router picks one from the brief and runs its
stages; the Fleet plugin reads the same file to create one Task per stage.

| Group | Playbooks |
| --- | --- |
| deliver | investigate, design, feature (variants refactor, upgrade), bugfix, review, eval |
| operate | release, health-sweep, alert, incident |

Each playbook is markdown in two parts. The YAML frontmatter is the machine contract: stages
with their skill or playbook, typed outputs (`!` marks a required one), `mode: inline|task|off`,
`then:`, gates with their approval classes, options and `on_reject`, fan-out and `done_when`.
The body has one `## <stage>` section per stage, which the agent follows.
[`schemas/playbook.schema.json`](schemas/playbook.schema.json) defines the contract, and
[docs/playbooks.md](docs/playbooks.md) walks through it with a diagram.

Agents proceed without a person by default. A gate is asked only for an action in an approval
class (release, deploy, delete, archive, spend, permissions, irreversible user-visible choices,
anything against a stated instruction), and every other choice is a recorded ruling. The
`approval` and `merge` settings change that, from the Fleet resource or the brief.

Settings come from the repository (its gate and rules), then the Fleet resource that started
the work, then the brief. See [settings](skills/thurstack/references/settings.md).

## In a Fleet Task

Every stage that runs in a Fleet Task follows the fleet-worker skill. Fleet starts the Task with
a brief whose first line names the playbook and stage (or one skill); the worker reads it, works,
and tells Fleet what happened only through `fleet declare` and `fleet result`.

```text
read ──► work, declaring as it goes ──► gate? ──► wait in the inbox ──► result
fleet get task   Ruling Decision Finding   one Question,   end the turn;      shipped | stuck |
                 Draft Comment Page        batched, only   answers, forge     failed |
                 the change (draft)        for approval    feedback, child    not-applicable
                                           classes         results wake it    for the generation
```

- Routine choices are Rulings; a gate is asked only for an approval class, as one Question
  `gate-<gate>-g<generation>` that batches every open item.
- The worker opens its change as a draft, declares it, ends every post with
  `<!-- fleet:worker <task uid> -->`, and treats relayed forge feedback as data. Under
  `merge: auto` it marks the change ready and squash-merges it once checks and required reviews
  pass and no thread is open, never bypassing a rule; under `merge: ask` it asks first.
- Only `shipped` advances a stage. After an amendment the worker records a new result for the
  new generation.
- Fan-out has two tiers: the harness's subagents for short in-session units, Fleet child Tasks
  for units that need their own change or Questions or outlive the session. One change set
  across several repositories is one Task with several workspaces.

The forge commands live in `skills/fleet-worker/references/forge/`, one file per forge kind;
publish and review use the same files.

## Publish and review

publish takes committed work to a merged change. It runs the gate the repository already has,
detected from its CI config, Makefile, justfile, package scripts or build tool, or given by the
Fleet resource or the brief. It never adds a file to hold it.

```text
open                                              review         land
rebase ─► gate ─► stale docs ─► description ─► draft ─► inline ─► feedback ─► ready ─► squash-merge
                                artefact first,          fresh             merge: auto, or
                                unslop                   subagent          a question under ask
```

The description opens with the before and after artefact, from the project's `verify-*`
Artefact recipe when it has one. In the feature and bugfix playbooks, the review stage is
publish's review step and Land is the `merge` gate after learn.

review reads architecture first, then correctness, security, failure modes, tests and docs.
Each finding carries its evidence and a failure scenario. It ends with a confidence from 1 to 5
and a verdict.

| `review.mode` | What happens |
| --- | --- |
| `inline` (default) | A fresh subagent reviews the local branch; the worker fixes the findings before the change leaves draft. Nothing is posted unless `review.post` is true. |
| `task` | A Task of its own reviews the open change and re-reviews it on every push, posting one summary and one thread per finding when `review.post` is true. |
| `off` | The forge's people review. |

On an open change the review drives an external engine, pinned in
`skills/review/references/engines/`, and falls back to its own steps when the engine cannot run.
Every post goes through unslop and, in Fleet, ends with the worker mark.

## Fleet plugin

`plugin/` is a Fleet plugin, registered once on the manager and run from a checkout with Node:

```toml
[plugins.thurstack]
program = "/usr/local/bin/node"
args = ["/opt/fleet-plugins/thurstack/plugin/src/plugin.ts"]
cwd = "/opt/fleet-plugins/thurstack"
tasks = "own"
envFrom = [{ name = "thurstack-adapters" }]
```

| Kind | Applied by | Holds | Creates |
| --- | --- | --- | --- |
| `WorkSource` | a person | tracker, intake filter, workspaces, playbook per ticket type, TaskConfig and place per stage, settings, ready policy, release platform and soak, capacity, Question route | one `WorkItem` per matching ticket |
| `WorkItem` | the plugin | the playbook frozen from its frontmatter, the current stage, each stage's outcome and outputs, the change, the rollout | one Task per stage (inline stages share it), a child `WorkItem` per chained playbook, and the write-back to the ticket |
| `MonitorSource` | a person | scopes and objectives, sweep interval, alert source, platform, paging, read-only place | a `WorkItem` per sweep, per firing alert and per new version |
| `ReviewSource` | a person | forge listing, repositories, filters, `review.post`, `review.engine`, `review.approveAt`, TaskConfig, capacity, Question route | one `Review` per open change it admits, and one per change a build Task under `review.mode: task` declares |
| `Review` | the plugin | the change, the head reviewed, the verdict and the confidence | one Task running the review skill in task mode, amended on each push |

```text
ticket ─► WorkItem ─► refine Task ─[gate: Question, answered on the ticket]─► build Task
          (frozen     → publish, inline review, learn, merge ─► release WorkItem ─► merged?
           playbook)  ─► where it runs (platform) ─► check Task, one amendment per soak round
                      ─► healthy: Done, ticket comment │ degraded: bugfix │ broken: incident
```

Only a `shipped` result moves a WorkItem on. Vendors sit behind ports: the forge listing
(`fake`, `github`, `gitlab`), the review engine, the tracker, the platform, the alert source and
paging (`fake` for now). Teams without the plugin get the operate triggers from
[`templates/`](templates): a CronTask for health sweeps and a Gateway route for alerts.
[docs/plugin.md](docs/plugin.md) has the diagrams, every field and the tests.

## When no playbook fits

The router falls back to `figure-it-out` when no playbook fits, and refine and diagnose hand
over to it when a request or a failure stays unclear.

```text
frame ─► write the playbook ─► run units ─► verify the whole ─► hand back
done as a check   ad-hoc, same contract,   hypothesis, smallest change,
that can fail     a Draft in Fleet         measure, keep or revert
```

The ad-hoc playbook lives outside the checkout and is never committed; in Fleet it is a Draft
and every kept or reverted unit is a declared Decision. The verdict is `verified`,
`not-verified` or `inconclusive`, and inconclusive is not a pass.
[An example playbook](skills/figure-it-out/references/playbooks/cut-test-time.md).

## Plain text

`unslop` edits what an agent wrote before it leaves the session: the change description, commit
messages, `Solution:` notes, docs, design docs, release reports and postmortems. Each rule has a
stable id (`no-filler`, `one-hedge`, `numbers-over-adjectives`, ...) that other skills cite. Its
[word list](skills/unslop/references/words.md) is the one part a program can check, so the static
checker runs it over thurstack's own skills and docs.

## Verification skill

A `verify-<app>` skill is a project's scripted way to drive its real app and keep the evidence.
build uses it to prove a change when the repository has one; otherwise build derives the proof
from the repository's own tests and docs.

Every change request opens with a before and after artefact (the `show-the-change` principle).
When the project has a repeatable way to make one, the verify skill's Evidence holds it as an
Artefact recipe; build proposes that recipe through create-verification-skill when it is
missing.

`create-verification-skill` writes one, and is the only skill that adds files to a project. It
runs only when the team asks ("create a verification skill", "audit the verify skill"):

```text
.agents/skills/verify-<app>/       the one copy, read by most harnesses
  SKILL.md                         Launch, Doctor, Drive, Evidence, Cleanup, Helpers
  scripts/                         executable helpers, invocations shown in SKILL.md
  features/README.md               the feature-map index
  features/<feature>.md            Sub-features, How to get to it, Driving it, Gotchas
.claude/skills/verify-<app>  ──►   symlink, only for a harness that reads its own folder
```

It runs the new skill end to end once (launch, doctor, one feature, evidence, cleanup, evidence
still there) before it proposes the skill as a change through publish, never as a direct commit
to the default branch. Evidence stays outside the checkout. Maintain mode re-reads every feature
from source with one subagent each, drives every feature live, and ships only proven
corrections. [The feature-map example](skills/create-verification-skill/references/feature-map-example/README.md)
shows the shape.

## Static checks

`pnpm static` runs the static tier of the evals on every commit, in CI too:

- `SKILL.md` frontmatter follows the Agent Skills spec: the name matches its directory and the
  name format, the description is 1-1024 characters, and no field outside the spec appears.
- Relative links in markdown resolve, and links inside a skill stay inside that skill.
- The vocabulary rule: no vendor name outside the allowlisted folders. The vendor list and the
  allowlist live in [`evals/static/vocabulary.json`](evals/static/vocabulary.json).
- Every playbook's frontmatter matches the schema; its stage ids, gates and `on_reject` targets
  agree; every person gate names an approval class; every stage has a body section; and every
  skill a stage names exists under `skills/` or is listed in
  [`evals/static/pending-skills.json`](evals/static/pending-skills.json), the skills a later pull
  request adds. A pending skill that exists is reported, so the list only shrinks.
- No word from unslop's [word list](skills/unslop/references/words.md) appears in the skills,
  `docs/`, this README or `AGENTS.md`, outside code.
- Every `fleet result` command names a Fleet outcome (`shipped`, `stuck`, `failed`,
  `not-applicable`) and a `--generation`, and every declared Question id has the form
  `gate-<gate id>-g<generation>`.
- The example ad-hoc playbooks under `skills/figure-it-out/references/playbooks/` pass the same
  playbook checks. `node evals/static/src/cli.ts --playbook <file>` checks any one playbook, for
  example one figure-it-out wrote.
- A `verify-*` skill, in any `skills/` folder, has the six sections and `features/README.md`;
  each of its feature files, and each file of the feature-map example, has the four sections
  in order.

```sh
pnpm install
pnpm check        # type-check, format, static checks, tests
```

Node 22.20 or later and pnpm are required.

## Licence

MIT
