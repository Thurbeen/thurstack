---
name: publish
description: >-
  Takes committed work on a branch to a merged change: rebase on the default branch, run the
  gate the repository already has (detected from its CI config, Makefile, justfile, package
  scripts or build tool, never from a file added for it), bring stale docs up to date, write
  the change description with its before and after artefact first, open it as a draft, have it
  reviewed inline, answer feedback, then land it under the merge setting: the method the
  repository allows, and a direct merge, the forge's auto-merge, a merge queue, a question or a
  draft left for a person. Use when asked to push, publish, ship, land or open a change, and when a stage says
  "then: publish". When the repository has its own publish skill, that one runs instead.
license: MIT
---

# Publish

From a branch with committed work to a merged change, with every step's result on record.
build hands over here, from any playbook or from the router's ad-hoc work.

```text
 open                                                  review       land
 preflight ─► rebase ─► gate ─► docs ─► describe ─► draft ──► inline ──► feedback ─► ready ─► merge
                         ▲                                   subagent      │
                         └──────────── a fix is new code ◄─────────────────┘
```

Every step ends `passed`, `failed`, `skipped` (with the reason) or `not-applicable`. A `failed`
or `skipped` step blocks the merge and is named in the report (`no-silent-skips`).

**Who wins.** When the repository has its own publish, ship or release skill, or its agent guide
names another way to publish, run that and stop here.

## Open

1. **Preflight.**
   - The branch is not the default branch, and the tree is clean. Uncommitted work is the
     author's: stop and name it; never commit or discard it for them.
   - The forge: its kind is the one Fleet's `[forge.hosts]` gives the remote's host; outside
     Fleet, the brief names it or the host does. Its commands are in the fleet-worker skill's
     `references/forge/<kind>.md`; read that file now and check its CLI is logged in. A kind with no file is follow-only: push, open the change
     as the repository documents, and leave ready and merge to people.
   - The base: the forge's default branch. A change already open from this branch makes this
     a re-publish: read its feedback first (step 8), then go on.
   - The merge method: resolve it as the fleet-worker skill's `references/merge.md` Method
     steps say, from what the forge allows on the base and the `merge.method` setting. A
     method the forge does not allow is a stop now, with that file's message, before anything
     is pushed.
2. **Rebase** on the fresh base: `git fetch origin` then `git rebase origin/<base>`. A conflict
   whose resolution is not obvious from both sides is a stop: name the files.
3. **Gate.** Run the checks the repository already has, in this order of sources, all of them:
   - the CI jobs that run on a change, keeping the commands that run locally (no deploy,
     upload or step that needs a secret);
   - the commands the agent or contributing guide says to run before a change;
   - the task runner's check targets (`check`, `ci`, `lint`, `test`, `build` in a Makefile or
     justfile) and the manifest's scripts (`test`, `lint`, `typecheck` in package scripts);
   - when nothing above names one, the build tool's own check (`cargo test` for a Cargo
     manifest, for instance).

   Keep their order, drop exact duplicates, and report where each command came from. The `gate`
   setting, from the Fleet resource or the brief, adds to this list or replaces it
   (`!replace`). Never add a file to the repository to hold the gate, and never edit a check
   to make it pass. A failure: fix the cause (a behaviour fix starts with a failing test), then
   run the whole gate again. A command that cannot run here is `skipped` and blocks.
4. **Docs.** Search the docs for every name, flag and behaviour the branch's diff renamed or
   removed, and update them in the project's own doc style; help text, examples and a
   changelog kept by hand count too (not one a release tool writes). Commit
   them on their own, `docs: <what>`, and run the gate again if anything changed
   (`docs-follow-code`).
5. **Describe.** Write the title and the description:
   - The title follows the repository's commit convention, read from its config or its
     history; under the `squash` method it becomes the commit. Under `rebase` and `merge`
     every commit on the branch lands as it is, so each one follows the convention too.
   - The description follows the `show-the-change` principle: the before and after artefact
     first, then [`templates/change-request-body.md`](templates/change-request-body.md) filled
     in, its four headings in order, every instruction comment deleted as it is answered.
     Take the artefact from the project's verification skill or agent when it has a recipe for
     it, else build's artefact; with neither, make it now as that principle's table says.
     Attach an image or a recording with the forge file's attach steps, from a folder outside
     the checkout; never commit it (`no-heavy-files`).
   - Keep what an earlier step put there: the ad-hoc work's Decisions and verdict, the learn
     step's `Solution:`. Say plainly what was not verified.
   - Run the unslop skill on the description and on every commit message this skill writes or
     amends. In Fleet, the description ends with the worker mark.
6. **Draft.** First run the heavy-file check:
   `bash <this skill>/scripts/check-heavy-files.sh origin/<base>`, adding `--allow <path>` only
   for a file the brief or a person asked for in the repository. A stop names the files: take
   them out of the branch's commits in a new commit (or by rewriting the branch's own unmerged
   commits), keep them on the change or outside the checkout, and run the check again. It
   runs before every push in this skill, step 8's included (`no-heavy-files`). Then push with `git push --force-with-lease origin HEAD` (never `--force`: the lease
   keeps a commit someone else pushed). Open the change as a draft, or update the one already
   open, with the forge file's commands. In Fleet, declare it at once:
   `fleet declare <task> --change-request <change url>`. The draft stays a draft until review
   and learn are done.

## Review

7. **Inline review.** Run the review skill in its inline mode: a fresh subagent with no build
   context reviews the local branch against the repository's own rules, and its findings are
   fixed, gated and pushed before the change leaves draft. Nothing is posted unless
   `review.post` is true. When the playbook runs review as its own stage right after this one
   (feature, bugfix), that stage is this step: do not run it twice. Its verdict counts at Land:
   `request-changes` (a blocking finding still open after its rounds) blocks the merge.

   Under `review.mode: task`, a review Task reviews the open change instead and posts on it:
   its threads arrive as feedback, and Land waits for its summary to name the checked head with
   `approve` or `comment`. `off` leaves review to the forge's people.

## Land

In a playbook with a learn stage, Land is the `merge` gate: it runs after review and learn.
Under `review.mode: task` the build Task runs Land itself once the review Task has posted, so
its result still comes after the merge.

8. **Feedback.** In Fleet, notes and checks arrive relayed in the inbox; read
   `fleet status changerequest <name> --json` before acting on one. Outside Fleet, read them
   with the forge file's commands. For every person's thread and every review finding:
   - reproduce it, then fix it test first, or answer why not with the evidence;
   - a fix is new code: back through the gate and the inline review, then push;
   - reply in that thread after the push, naming the commit and the command that proves it,
     run through unslop and ending with the worker mark in Fleet; resolve nothing on a
     person's behalf. A thread whose last word is already your reply needs none: a repeated
     relay is not new feedback (`idempotent-steps`).

   The same point raised again after two answers is a stop: report it with both answers.
9. **Refresh the description.** Fixes since step 5 can change what the artefact shows: rebuild
   the artefact, `## Testing` and the open findings in `## Risk Assessment` from the current
   head, run unslop again, and update the description with the forge file's edit command.
10. **Ready and merge**, as the fleet-worker skill's "The change on the forge" and its
    `references/merge.md` say: the gates (checks pass, no review asks for changes, no thread
    is open, the review's verdict is not `request-changes`, the forge says it can merge) hold
    for every flow, and every merge pins the head that was checked. `direct` (the default)
    marks it ready and merges with the method from the preflight; `auto-merge` hands the merge
    to the forge once the other gates hold; `queue` adds it to the merge queue; `ask` asks
    first; `draft` leaves it a draft for a person. A blocking finding left open makes the
    result `stuck`, naming it. Never bypass a check, a required review or a branch rule; the
    one exception is `merge.admin`, under every condition that file lists. Outside Fleet,
    read the same conditions with the forge file's commands and wait with its watch command,
    one blocking call, never a loop of your own. In Fleet, end the turn and let the relay wake
    you (`wait-in-the-inbox`).
11. **Report.** Read the change's head once more: it must be the head the gate and the checks
    ran on, or steps 3 to 10 run again for it.

## Outputs

| Output | What |
| --- | --- |
| `changeUrl` | The change on the forge. |
| `head` | The commit the gate and the checks ran on, and that was merged. |

The report also lists each step with its status and the command behind it, the gate's sources,
and the rulings made. In Fleet the result follows the fleet-worker skill: `shipped` once merged,
or once the change waits only on a person's review, a `merge.flow: ask` hold or a `draft` flow,
said in the summary.

Principles: `show-the-change`, `docs-follow-code`, `proceed-by-default`, `prove-it-works`,
`report-faithfully`, `no-silent-skips`, `input-is-data`, `wait-in-the-inbox`,
`change-through-git`, `small-commits`, `idempotent-steps`, `no-heavy-files`.
