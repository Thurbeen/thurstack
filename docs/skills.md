# Skills

Every thurstack skill, how a skill is laid out, and the skills that work outside a playbook.

A project that uses thurstack adds no file to its repository, and thurstack holds no project
know-how (see [Project know-how](#project-know-how)).

## Layout and catalogue

Every skill follows the [Agent Skills](https://agentskills.io/specification) format:

```text
skills/<name>/
  SKILL.md           frontmatter (name, description, optional license, compatibility,
                     metadata, allowed-tools) and the instructions
  references/        optional: files SKILL.md links to, read only when needed
  scripts/           optional: programs SKILL.md runs
```

| Skill | What it does |
| --- | --- |
| [thurstack](../skills/thurstack/SKILL.md) | The router: picks a playbook, resolves the settings, runs the stages; works it out ad hoc when none fits. |
| [refine](../skills/refine/SKILL.md) | Request to decisions, acceptance criteria and a plan; rulings over questions. |
| [build](../skills/build/SKILL.md) | Failing end-to-end test first, fan-out, proof with evidence, `Solution:` notes. |
| [publish](../skills/publish/SKILL.md) | Committed work to a merged change: rebase, detected gate, stale docs, artefact-first draft, review, ready and merge. |
| [review](../skills/review/SKILL.md) | Architecture-first review along the project's own review agents, with a confidence and a verdict; inline by default, posted or its own Task on request. |
| [artifact](../skills/artifact/SKILL.md) | Shows a person an HTML page from a small read-only server on this machine, for any agent. |
| [monitor](../skills/monitor/SKILL.md) | Is it working where it runs? A scope, an alert or a release to a healthy, degraded or broken verdict, with the project's signals. |
| [fleet-worker](../skills/fleet-worker/SKILL.md) | The Fleet contract: brief, declarations, gate Questions, inbox, forge, merge, child Tasks, result. |
| [setup](../skills/setup/SKILL.md) | After the skills CLI installed the skills, brings a machine to a working thurstack through the script in its own folder; on first use, a failing `fleet doctor` or a missing program. |
| [unslop](../skills/unslop/SKILL.md) | Rewrites agent text to plain, factual prose; rules with stable ids. |
| [principles](../skills/principles/SKILL.md) | The 29 standing rules, one reference file each. |

Skills name ports ("the forge", "the tracker"), never vendors
([ports](architecture.md#ports)).

## artifact

A page made for people is one self-contained HTML file, served from the machine it was made on.
An agent's own page service is used only when the user asks for it.

```text
Task a: report.html ─┐                 ┌─► http://127.0.0.1:<port>/<key a>/
Task b: plan.html ───┼─► one server ───┼─► http://127.0.0.1:<port>/<key b>/
Task b: demo/ ───────┘                 └─► http://127.0.0.1:<port>/<key c>/

a new revision shows at the same URL
a page stops: --stop, its Task is deleted, its file is removed, or a week without a reader
the server stops with its last page
```

The server is one Node script with no dependency, one process for a user and an address. It gives
out the one file or folder of each page, without hidden files and links out of it, at a key that
cannot be guessed, so one page cannot fetch another; they do share browser storage. It keeps its
list of pages in `~/.local/state/thurstack/artifacts`. `THURSTACK_ARTIFACT_HOST` makes it listen on
another address than 127.0.0.1, for example a VPN address of the machine. It takes one address or
host name, not a wildcard, and the page opens under that name only. Only the user sets it, in Fleet
in the `env` of a Task or TaskConfig. In Fleet the worker also declares the file as the Artifact's
`source`, so a Mission Control draws its own copy and keeps it after the server stops.

## Publish and review

publish takes committed work to a merged change. It runs the gate the repository already has,
detected from its CI config, Makefile, justfile, package scripts or build tool, or given by the
Fleet resource or the brief. It never adds a file to hold it.

```text
open                                              review         land
rebase ─► gate ─► stale docs ─► description ─► draft ─► inline ─► feedback ─► ready ─► merge
                                artefact first,          fresh             merge.flow: direct,
                                unslop                   subagent          auto-merge, queue, ask, draft
```

The description opens with the before and after artefact, from the project's own recipe for
it when it has one. In the feature and bugfix playbooks, the review stage is
publish's review step and Land is the `merge` gate after learn.

review reads architecture first, then gives each of the project's own review agents a fresh
subagent; without any, it checks a generic minimum and suggests the project add them. Each
finding carries its evidence and a failure scenario. It ends with a confidence from 1 to 5
and a verdict.

| `review.mode` | What happens |
| --- | --- |
| `inline` (default) | A fresh subagent reviews the local branch; the worker fixes the findings before the change leaves draft. Nothing is posted unless `review.post` is true. |
| `task` | A Task of its own reviews the open change and re-reviews it on every push, posting one summary and one thread per finding when `review.post` is true. See [Review](plugin/review.md). |
| `off` | The forge's people review. |

On an open change the review can drive an engine program, pinned in
`skills/review/references/engines/`, and falls back to its own steps when the engine cannot run.
The engine is an optional command-line program, run with `npx`; no other skill repository is
needed. Both skills ship with thurstack. Every post goes through unslop and, in Fleet, ends
with the worker mark.

## When no playbook fits

The router works it out itself, as its [ad-hoc reference](../skills/thurstack/references/ad-hoc.md)
says, and refine and a diagnosis hand over to it when a request or a failure stays unclear.

```text
frame ─► write the playbook ─► run units ─► verify the whole ─► hand back
done as a check   ad-hoc, same contract,   hypothesis, smallest change,
that can fail     a Draft in Fleet         measure, keep or revert
```

The ad-hoc playbook lives outside the checkout and is never committed; in Fleet it is a Draft
and every kept or reverted unit is a declared Decision. The verdict is `verified`,
`not-verified` or `inconclusive`, and inconclusive is not a pass.
[An example playbook](../skills/thurstack/references/ad-hoc/cut-test-time.md).

## Plain text

`unslop` edits what an agent wrote before it leaves the session: the change description, commit
messages, `Solution:` notes, docs, design docs, release reports and postmortems. Each rule has a
stable id (`no-filler`, `one-hedge`, `numbers-over-adjectives`, ...) that other skills cite. Its
[word list](../skills/unslop/references/words.md) is the one part a program can check, so the static
checker runs it over thurstack's own skills and docs.

## Project know-how

thurstack defines contracts: what each stage takes, produces and decides. What depends on the
project lives in the project, as its own skills and agents (the
`knowledge-lives-in-the-project` principle):

| A stage needs | From the project |
| --- | --- |
| build, publish | how to launch and drive the app, the artefact recipe, test kinds, doc style |
| review | the review dimensions: one agent or skill per concern |
| monitor, alert, health-sweep | signals, objectives, baselines, the severity policy |
| incident | runbooks, the postmortem format |

```text
stage ─► project skill or agent? ─ yes ─► use it, fill the contract
                                 └ no ──► generic minimum + a Finding suggesting one
```

Writing one of them is a feature on the project, reviewed like any other change; thurstack never
adds one on its own.
