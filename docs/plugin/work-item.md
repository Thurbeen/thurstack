# WorkItem

One piece of work run through one playbook, a Task per stage. Created by a
[WorkSource](work-source.md) or [MonitorSource](monitor-source.md), or by another `WorkItem` for a chained playbook. Its spec is fixed
(`immutableSpec`) and it holds a finalizer.

## Spec

Written by the source or the parent item, never changed.

| Field | Meaning |
| --- | --- |
| `source` | `kind` (`WorkSource` or `MonitorSource`) and `name` of the source whose settings it runs under. |
| `playbook` or `skill` | The playbook to run, or one skill to run in one Task. Exactly one. |
| `input` | `title`, `text` and optional `url` of the request, quoted as data in every brief. |
| `ticket` | `key` and `url` of the tracker ticket, when there is one. |
| `workspace` | The workspace URLs of every stage Task. |
| `parent`, `depth` | For a chained item: the item that waits for it, and how deep the chain is (4 at most). |
| `change` | The change it follows: `url` and the `changeRequest` name. |
| `handoff` | The parent's outputs so far. |

## Status

| Field | Meaning |
| --- | --- |
| `phase`, `reason`, `endedAt` | See Phases; why and when it ended. |
| `observedGeneration` | The spec generation the last pass read. |
| `playbook` | The frozen playbook: its stages with their modes resolved. |
| `step`, `stages.<id>` | The step it is on; per stage, its `task`, or its `child` and `childUid`, the `outcome`, the `outputs`, `skipped`, and `nextRoundAt` while soaking. |
| `outputs` | Every output so far, the handoff included. |
| `change` | The change it follows: the spec's, then the last one a stage Task declared. |
| `rollout` | Where the merged change runs, and when that was checked. |
| `notes` | The declared Decisions and Rulings, the last 50. |
| `comment` | The ticket comment: its count `n` and the `digest` of what it says. |
| `sent` | The last 200 effect keys planned, so a key the manager rotated out is not planned again. |
| `conditions` | See Phases. |

## How it runs

```mermaid
flowchart TD
  P[observe: read the playbook's frontmatter<br/>from the pinned checkout] --> F[freeze it in status]
  F --> S{next step}
  S -->|task stage + its inline stages| T[create the stage Task, dispatch false]
  T -->|capacity| D[patch dispatch true]
  D --> Q{result for the current generation}
  Q -->|shipped| O[record the outputs, quote them in the next brief]
  O --> S
  Q -->|stuck, failed| B[Blocked]
  Q -->|not-applicable| E[Ended, or skipped when the stage has a condition]
  S -->|playbook: stage| C[child WorkItem, wait for Done]
  C --> S
  S -->|none left| Done[Done: retire the stage Tasks]
```

- **The playbook.** The first pass reads the playbook's frontmatter through an `observe` probe,
  from the `skills/` folder of the checkout the plugin runs from (or `THURSTACK_SKILLS_DIR`), and
  freezes it in `status.playbook` with each stage's mode resolved against the settings. A
  running item never sees a later edit of the playbook or the settings.
- **Steps.** A `task` stage starts a Task; the `inline` stages after it run in the same Task;
  `off` stages are skipped; the first stage always gets a Task. A `then:` skill stays in its
  stage's Task. A `playbook:` stage creates a child `WorkItem`, `<item>-<stage>`, with the
  change and every output so far, and the parent waits for it. Chains stop at depth 4.
- **Stage Tasks.** Each is named `<item>-<stage>`, labelled `thurstack.dev/workitem`,
  `thurstack.dev/stage`, `thurstack.dev/playbook` and the source's label, created with
  `dispatch: false` and patched to `true` once the source has capacity, oldest first. The brief
  opens `Use the thurstack skill. Playbook: <name>. Stage: <id>.`, lists the stages it runs and
  their conditions, carries the settings, and quotes the ticket and every earlier output as data.
  Its `spec.outputs` are the outputs of its stages; an inline stage with a condition has none
  required.
- **Advancing.** Only a `shipped` result for the Task's current generation moves the item on.
  `stuck` and `failed` leave it `Blocked` until a person amends the Task and a later result
  ships. `not-applicable` skips a stage that has a condition and ends the item otherwise.
- **Conditions.** A chained stage's `when:` written as `<output> is [not] <value>` (or
  `is [not] empty`) is decided by the plugin from the outputs so far, so `release` starts
  `bugfix` only on a degraded verdict. Any other wording is left to the stage's own Task.
- **Review.** Under `review.mode: task`, the review stage gets no Task: the build Task carries
  `thurstack.dev/review-source: <settings.review.source>`, and that ReviewSource starts the
  review as soon as the build declares its change. `inline` keeps review in the build Task.
- **Gates.** The worker declares a gate as a Question. The stage Tasks carry the Question route,
  so the Gateway posts it; with a ticket, the plugin also posts it on the ticket and appends the
  first reply written after it to the Task's inbox as the answer (`answers: [<id>]`); one
  reply answers one Question, oldest Question first. A Question the worker closed
  (`QuestionClosed`) is not posted, gets no answer and keeps no item waiting. The one in
  `replacedBy` takes its place in that order, and a reply written before that one was posted
  answers nothing.
- **Write-back.** On a ticket, the plugin keeps one comment up to date with the stage states,
  the change and every declared Decision and Ruling, edited in place. A declared Finding is
  filed as a new ticket when the source has a tracker; a Page goes to the paging adapter when
  its severity is in `paging.severities`. Each write is an effect whose key names the Task and
  the declaration, so it runs once. A write the adapter reports as `failed` is planned again
  under `retry/2/<key>`, then `retry/3/<key>`; after the third, or when an answer was lost
  (`unknown`), the item raises `NeedsAttention` (`WriteBackFailed`) and plans it no more. A lost
  Finding or Page keeps the condition until the item is deleted.
- **Release.** A `release` item that follows a change waits for its ChangeRequest to merge
  (`Merging`), then asks the platform where the change runs and checks again every
  `release.pollMs` (`Rollout`) until it reaches the environments. Then it creates the check
  Task. Each healthy round is followed, `soakMs / (rounds - 1)` later, by an amendment of the
  same Task (`reason: round <n>`, fenced with `ifGeneration`), never by a sleeping worker. A
  verdict other than healthy, or the last round, moves on: `bugfix` on degraded, `incident` on
  broken. A closed change ends the item.
- **Lost creates.** A Task or child recorded but never seen is created again under the same
  name; only one that was seen and then disappeared ends the item.
- **Finishing.** `Done` and `Ended` delete the stage Tasks. A person who deletes a stage Task
  ends the item. A WorkSource item stays until its
  ticket leaves the intake; deleting it posts a last comment on the ticket. A MonitorSource item
  deletes itself a day after it ends. An item whose source is gone deletes itself.

Phases: `Reading`, `Queued`, `Running`, `Asking`, `Blocked`, `Waiting`, `Merging`, `Rollout`,
`Soaking`, `Done`, `Ended`. Conditions, all three on every pass: `Done`, `NeedsAttention` (an
unreadable playbook, a stage that did not ship, a Task that needs a person, a write-back that
failed, a refused verb, in that order), `WaitingOnPerson` (an open Question and where it waits).

Code: `plugin/src/work-item.ts`, with `playbook.ts`, `work-brief.ts`, `write-back.ts` and
`item-source.ts`. Tests: `plugin/test/work-item.test.ts`, `playbook.test.ts` (the steps a
playbook freezes into) and `frontmatter.test.ts` (every playbook read as the YAML parser does).

## Decisions

- **The playbook is read in `observe`**, because `reconcile` is pure, and frozen in status so a
  running item never sees a later edit.
- **Each stage is a new Task.** A new deliverable needs a new Task; amendments only add to the
  same deliverable, as the release check rounds do.
- **A lost answer is not retried.** Fleet never repeats an effect key, and an `unknown` receipt
  may have acted, so only a `failed` write gets a new key; a second Page for one incident is
  worse than a person checking one.
- **The plugin waits, not the worker.** Rollout checks and soak rounds are scheduled by the
  item and sent as amendments, so no session sleeps.
