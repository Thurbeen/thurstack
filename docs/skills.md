# Skills

Every thurstack skill, how a skill is laid out, and the skills that work outside a playbook.

A project that uses thurstack adds no file to its repository. The one exception is a verification
skill, and only when the team asks for one (see [Verification skill](#verification-skill)).

## Layout and catalogue

Every skill follows the [Agent Skills](https://agentskills.io/specification) format:

```text
skills/<name>/
  SKILL.md           frontmatter (name, description, optional license, compatibility,
                     metadata, allowed-tools) and the instructions
  references/        optional: files SKILL.md links to, read only when needed
```

| Skill | What it does |
| --- | --- |
| [thurstack](../skills/thurstack/SKILL.md) | The router: picks a playbook, resolves the settings, runs the stages. |
| [refine](../skills/refine/SKILL.md) | Request to decisions, acceptance criteria and a plan; rulings over questions. |
| [build](../skills/build/SKILL.md) | Failing end-to-end test first, fan-out, proof with evidence, `Solution:` notes. |
| [publish](../skills/publish/SKILL.md) | Committed work to a merged change: rebase, detected gate, docs, artefact-first draft, review, ready and merge. |
| [review](../skills/review/SKILL.md) | Architecture-first review with a confidence and a verdict; inline by default, posted or its own Task on request. |
| [monitor](../skills/monitor/SKILL.md) | Live signals for a scope or a release to a healthy, degraded or broken verdict. |
| [triage](../skills/triage/SKILL.md) | Groups alerts, assesses severity, decides ignore, ticket or incident. |
| [diagnose](../skills/diagnose/SKILL.md) | Root cause from signals, changes and deploys; read-only. |
| [remediate](../skills/remediate/SKILL.md) | A diagnosis to a reviewed change. |
| [postmortem](../skills/postmortem/SKILL.md) | Blameless write-up; each action becomes a Finding. |
| [create-verification-skill](../skills/create-verification-skill/SKILL.md) | Writes or maintains a project's `verify-<app>` skill, proven end to end; on request only. |
| [figure-it-out](../skills/figure-it-out/SKILL.md) | The fallback when no playbook fits: writes an ad-hoc playbook, runs each unit as a hypothesis. |
| [fleet-worker](../skills/fleet-worker/SKILL.md) | The Fleet contract: brief, declarations, gate Questions, inbox, forge, merge, child Tasks, result. |
| [setup](../skills/setup/SKILL.md) | After the skills CLI installed the skills, brings a machine to a working thurstack through the script in its own folder; on first use, a failing `fleet doctor` or a missing program. |
| [docs](../skills/docs/SKILL.md) | Few plain docs in a tree that maps the system, SVG diagrams for both themes beside their doc, docs that move with the code. |
| [unslop](../skills/unslop/SKILL.md) | Rewrites agent text to plain, factual prose; rules with stable ids. |
| [test-strategy](../skills/test-strategy/SKILL.md) | Picks the kinds of test from the project's risks, sets them up in its gate, deletes tests that guard nothing, records each choice. |
| [principles](../skills/principles/SKILL.md) | The 28 standing rules, one reference file each. |

Skills name ports ("the forge", "the tracker"), never vendors
([ports](architecture.md#ports)).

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

The description opens with the before and after artefact, from the project's `verify-*`
Artefact recipe when it has one. In the feature and bugfix playbooks, the review stage is
publish's review step and Land is the `merge` gate after learn.

review reads architecture first, then correctness, security, failure modes, tests and docs.
Each finding carries its evidence and a failure scenario. It ends with a confidence from 1 to 5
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
[An example playbook](../skills/figure-it-out/references/playbooks/cut-test-time.md).

## Plain text

`unslop` edits what an agent wrote before it leaves the session: the change description, commit
messages, `Solution:` notes, docs, design docs, release reports and postmortems. Each rule has a
stable id (`no-filler`, `one-hedge`, `numbers-over-adjectives`, ...) that other skills cite. Its
[word list](../skills/unslop/references/words.md) is the one part a program can check, so the static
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
corrections. [The feature-map example](../skills/create-verification-skill/references/feature-map-example/README.md)
shows the shape.
