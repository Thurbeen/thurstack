# Review

One review Task for one open change, re-run on every push. Created by a
[ReviewSource](review-source.md), one per open change, named `review-<project>-<number>-<hash of host and
project>`. Its spec is fixed (`immutableSpec`) and it holds a finalizer, so deleting it first
deletes its review Task.

- It creates one Task with the same name, `dispatch: false`, whose brief opens
  `Use the thurstack skill. Skill: review.` and carries `review.mode: task`, `review.post`,
  `review.approveAt`, and `review.engine: generic` when the source asks for it. It ends with the
  source's `review.guidance`. The Task declares the outputs `verdict`, `confidence`
  and `findings`. Only the change's URL and head go in the brief: the title and description are
  not quoted.
- It sets `dispatch: true` once fewer than `capacity.maxActive` of its source's review Tasks run,
  oldest first. Under `dispatch.by: person` it never does; a person dispatches the Task.
- While its source is suspended it creates, amends and dispatches nothing, and still records
  results. A listed change's close shows once the source lists again; a build's change still
  retires it through its ChangeRequest.
- When the change's head moves, it amends the Task with the new head, fenced with
  `ifGeneration` on the Task's generation, so a repeated pass amends once. The amendment's
  reason is `head <sha>`, which is how a later pass knows the head each generation reviewed.
- It records the latest result as `status.lastResult`, and the latest `shipped` one as
  `status.reviewed`: the head reviewed, the verdict and the confidence. The phase is `Reviewed`
  once the current head has a shipped result.
- It retires when the change merged or closed: its ChangeRequest says so, or a complete listing
  no longer has the change. It also retires when its source is gone. A person who deletes the
  review Task cancels the review of that head; the next push starts a new Task.

## Spec

Written by the ReviewSource, never changed.

| Field | Meaning |
| --- | --- |
| `source` | Its ReviewSource. |
| `change` | `host`, `project`, `number` and `url` of the change. |
| `workspace` | What the review Task clones. |
| `changeRequest`, `build` | For a build Task's change: the ChangeRequest that carries its state and head, and the build Task. |

## Status

| Field | Meaning |
| --- | --- |
| `phase` | See below. |
| `observedGeneration` | The spec generation the last pass read. |
| `head` | The change's head, from the listing or the ChangeRequest. |
| `task` | The review Task: `name`, `uid` once seen, and the `head` its brief named. |
| `lastResult`, `reviewed` | The latest result, and the latest `shipped` one: `head`, `generation`, `outcome`, `verdict`, `confidence`, `at`. |
| `seenAt` | When a listing last had the change. |
| `cancelledHead` | The head whose Task a person deleted. |
| `conditions` | See below. |

Phases: `Queued`, `Reviewing`, `Reviewed`, `Cancelled`, `Retiring`. Conditions: `Reviewed` (the
current head has a shipped result), `NeedsAttention` (`TaskNeedsAttention`, `ResultNotShipped`,
`VerbRefused`, `StoreUnknown`) and, once it retires, `Retiring` with the reason beside them. While its
source, Task or ChangeRequest cannot be read it keeps its status and changes nothing else.

Code: `plugin/src/review.ts`, with `brief.ts`. Tests: `plugin/test/review.test.ts`.

## Decisions

- **One Task, amended per push.** A new head is more of the same deliverable, so it is an
  amendment, not a new Task; the `ifGeneration` fence makes a repeated pass amend once.
- **The brief carries only the change's URL and head.** The title and description are written
  by whoever opened the change, so they are not quoted into the brief (`input-is-data`).
