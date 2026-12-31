# Merge

How a change lands: the method, the flow, and the one exception. publish reads this at its
preflight (the method) and at Land (the flow); the forge file of the change's kind has the
commands each step names.

```text
preflight                          Land, once review and learn are done
merge.method ─► allowed? ─ no ──► stop: name the method and what the forge allows
   │ yes
   ▼
merge.flow ──► direct ───── gates hold ──► merge, pinned to the checked head
           ├─► auto-merge ─ gates but checks hold ──► the forge merges once checks pass
           ├─► queue ────── gates hold ──► the forge's merge queue merges
           ├─► ask ──────── gates hold ──► Question gate-merge-g<n>
           └─► draft ────── stays a draft; a person marks it ready and merges
gates hold except required checks that never ran, and merge.admin allows ──► administrator merge
```

## Settings

From the Fleet resource's `settings` or the brief, like every other setting. Both describe one
repository: a Fleet resource that serves several repositories with different rules needs one
resource per rule set, and a brief names the repository its settings are for.

| Key | Default | Values |
| --- | --- | --- |
| `merge.flow` | `direct` | `direct`, `auto-merge`, `queue`, `ask`, `draft`, as below. |
| `merge.method` | the first of `squash`, `rebase`, `merge` the forge allows | `squash`: one commit, titled by the change. `rebase`: the branch's commits replayed on the base. `merge`: a merge commit. |
| `merge.admin` | none | The administrator-merge exception: `allow`, `reason`, `until`. Never the default. |

`merge: auto` is the older name for `merge.flow: direct`, and `merge: ask` for
`merge.flow: ask`.

```yaml
settings:
  merge:
    flow: direct
    method: rebase
```

## Method

At publish's preflight, before any work is pushed:

1. Read what the forge allows on the base, with the forge file's "Allowed merge methods"
   commands: the repository's switches, narrowed by any rule on the base branch. A merge queue
   on the base fixes the method to the queue's.
2. With `merge.method` set, it must be in that list. When it is not, stop and record `stuck`
   with this message, filled in: "merge.method rebase is not allowed on acme/app (main): the
   forge allows squash. Change merge.method, or the repository's merge settings." Nothing is
   pushed or opened.
3. With no `merge.method`, take the first of `squash`, `rebase`, `merge` the list holds, and
   record it as a Ruling.
4. Under `squash` the change's title becomes the commit. Under `rebase` and `merge` every
   commit on the branch lands as it is, so each one follows the commit convention before the
   change opens (`small-commits`).

## Gates

Every flow keeps the same gates; only who presses merge changes. They hold when
`fleet status changerequest <name> --json` (outside Fleet, the forge file's commands) shows:

- `state` open, and the change is ready;
- `head.checks` `passed`, on the head the local gate ran on;
- `reviewDecision` not `changes-requested`, and no required review missing;
- `threads.unresolved` 0, and the review verdict not `request-changes`;
- `mergeable.value` true.

Every merge pins that head, so a push after the check cannot merge unchecked.

## Flows

| Flow | Who marks ready | Who merges | The result |
| --- | --- | --- | --- |
| `direct` | the worker | the worker, once the gates hold, as a Ruling | `shipped` after the merge |
| `auto-merge` | the worker | the forge, once its required checks pass | `shipped` once `state` is merged |
| `queue` | the worker | the forge's merge queue | `shipped` once `state` is merged |
| `ask` | the worker | the worker, after the person answers merge | `shipped` after the merge, or with the hold in the summary |
| `draft` | a person | a person | `shipped` once review and learn are done, saying the change waits for a person |

- **direct.** Merge with the forge file's "Merge" command and the method from the preflight.
- **auto-merge.** Once every gate but the checks holds (the local gate passed, threads 0, no
  changes requested, the review verdict not `request-changes`), set the forge's auto-merge on
  the checked head with the forge file's command. After every push, set it again on the new
  head. A new person's thread or a `changes-requested` review turns it off until it is
  answered. A forge or repository without auto-merge falls back to `direct`, as a Ruling.
- **queue.** Once the gates hold, add the change to the queue with the forge file's command.
  The queue builds the change on top of the others and merges it; a relay that the queue
  dropped the change is feedback: read its failed check and fix the cause. A base with no
  queue falls back to `direct`, as a Ruling.
- **ask.** When the gates hold, ask `gate-merge-g<generation>` with one decision in its
  `decisions` block: options merge and hold, recommendation merge. Merge on merge. On hold, leave it open and record `shipped` with the
  hold in the summary: the change is done, the merge is the person's.
- **draft.** Never mark it ready and never merge. The change stays open as a draft. A Fleet
  resource whose ready policy marks changes ready on a `shipped` result would undo that: under
  `draft` its `ready.policy` is `null`. A worker whose Task's `spec.forge.draft.policy` (in `fleet get task <task>`) is set
  records `stuck`, naming it, instead of a `shipped` that would mark the change ready.

Only `ask` asks. Every other flow is a Ruling, never a Question (`proceed-by-default`).

## The administrator exception

An administrator merge goes past the forge's rules. The worker uses one only under
`merge.admin`, and only when all of these hold on the head it merges:

1. **Opted in.** `merge.admin.allow` is `true`, with a `reason`. A brief can turn it off for one
   Task with `merge.admin.allow: false`.
2. **Not expired.** `until`, when set, is a date not yet past or a condition that does not hold
   yet. "until the required checks can run" expires once the base's latest commit has a
   required check that ran, read with the forge file's "Why a check did not run" commands. Once
   it expires, merge as the flow says and declare a Finding asking to remove the exception.
3. **Every gate the worker can check passed.** The whole local gate passed on this head, the
   review verdict is not `request-changes`, `threads.unresolved` is 0, `reviewDecision` is not
   `changes-requested` and no required review is missing, the change is ready and has no
   conflict, and the method is allowed.
4. **Only blocked required checks stand in the way.** Every check that has not passed carries
   the forge's own message that its job was never started (the runners refused it for a
   billing or spending limit, or the account has no runner), read with the forge file's "Why a
   check did not run" commands, and the base's latest commit shows the same block, so the cause
   is the account, not the change. Where the checks run only on changes, the base has none: take
   the head of another open change instead, and with no other change the exception does not
   apply. The change touches no CI configuration: a broken workflow
   file also stops checks from starting. One check that failed on the code, one still running,
   or one without that message rules the exception out.
5. **The forge kind has one.** The forge file names an "Administrator merge" command. A kind
   without one is follow-only for this step: record `stuck`, naming the blocked checks.

Then, before merging, record the Decision. In Fleet, declare it, under 4000 bytes; outside
Fleet, put the same text in the report and in a comment on the change:

```sh
fleet declare <task> --json '{"kind":"Decision","id":"merge-admin-g<generation>","text":"Administrator merge of <change url> at <head>: required check <name> never ran (<forge message>); local gate passed: <commands>.","reason":"merge.admin: <reason>, until <until>"}'
```

Merge with the forge file's "Administrator merge" command, pinned to the head, and say in the
result's summary that the exception was used. Under `ask`, the merge question names the
administrator merge; under `draft` the exception is never used.

The exception never covers a missing review, a failed check, a conflict or a rule other than
the blocked checks: those wait for a person as in every other repository.

### Removing it

Delete `merge.admin` from the settings that hold it: the Fleet resource's spec
(`fleet apply` it again) or the private settings file a dispatcher copies into briefs. The next
Task merges under the flow alone. Remove it as soon as the required checks can run again; the
worker's Finding is the reminder.

```yaml
settings:
  merge:
    method: rebase
    admin:
      allow: true
      reason: the CI runners refuse every job until the account's billing limit is raised
      until: the required checks can run
```
