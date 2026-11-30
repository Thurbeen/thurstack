# Publish and review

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

On an open change the review can drive an engine program, pinned in
`skills/review/references/engines/`, and falls back to its own steps when the engine cannot run.
The engine is an optional command-line program, run with `npx`; no other skill repository is
needed. Both skills ship with thurstack.
Every post goes through unslop and, in Fleet, ends with the worker mark.

The skills: [publish](../skills/publish/SKILL.md) and [review](../skills/review/SKILL.md).
