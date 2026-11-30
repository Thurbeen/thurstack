---
name: build
description: >-
  Implements a plan test first: a failing end-to-end test, then the smallest change that makes
  it pass, proven with evidence from the repository's own checks or its verify skill. Splits
  the plan into units for subagents or child Tasks, reviews each unit with a fresh subagent,
  and keeps progress notes outside the checkout. Use to write or change code for a feature,
  bugfix, refactor or upgrade once a plan exists, and for the learn step that records a
  Solution note.
license: MIT
---

# Build

From a plan to a proven change on a branch, ready to publish.

## Before the first line

- **Progress notes** live outside the checkout, in the harness's scratch space, never
  committed: the plan's units, their state, the evidence collected. Update them as units land
  so a restarted session picks up where it stopped: it reads the notes, the branch and any open
  change first, and redoes nothing they show done (`idempotent-steps`).
- **The gate** is what the repository already runs: its CI workflows, Makefile, justfile,
  package scripts or build tool. A setting or the brief can name it instead.
- **Proof.** If the repository has a project-local skill named `verify-*` in its skill folders
  (see [skill folders](references/harness/skill-folders.md)), load it and use it to prove the
  change. Otherwise derive the proof from the repository: its end-to-end tests, how its CI runs
  the product, its docs on running it locally.

## Steps

1. **Failing test first.** Write the end-to-end test for the first acceptance criterion (or
   the bug report) and run it. It must fail, and for the reason the criterion describes, not a
   typo or an import. A refactor instead pins today's behaviour with passing tests. The other
   kinds refine chose are set up with the test-strategy skill's `set-up` mode: each proven to
   fail when its risk happens, wired into the gate, recorded in the `## Tests` section.
2. **Fan out** per the plan's units:
   - short units go to subagents: read-only ones share the checkout, a unit that writes gets
     its own worktree; a fresh subagent with no build context reviews each unit;
   - a unit that needs its own change, its own Questions or outlives the session becomes a
     child Task, created and followed as the fleet-worker skill's child Tasks reference says;
   - one change set across several repositories stays one unit in one Task with several
     workspaces;
   - without subagents, run the units one after another with the same steps.
3. **Smallest change** that makes the test pass, reusing an existing helper, script or skill
   before writing a new one (`least-work`). No comments in code: rename, extract or add a
   type; where that is not possible yet, put `MUST KILL: <rename|extract|type|rearchitect> —
   <what>` on the symbol.
4. **Repeat** per criterion. Small Conventional Commits, one intent each. Update the docs the
   change makes stale, as the docs skill says. Run the unslop skill on every commit message and every doc you wrote. Check every new dependency's version in its registry; pin the latest
   stable.
5. **Prove it.** Run the full gate, then the verify skill or the derived proof against the
   final state. Collect the evidence: commands and their output, test names, screenshots.
6. **Show the change.** Produce the before and after artefact the `show-the-change`
   principle asks for, for the change description. Use the verify skill's Artefact recipe
   when it has one. When it has none and the way to produce it is a repeatable pattern for
   this project (a recording of the web app, a diagram rendered from its config, a CLI
   transcript), propose a recipe through create-verification-skill as its own change the team
   reviews; produce this change's artefact by hand meanwhile.

## Outputs

`evidence`: each acceptance criterion with the test or check that proves it and where its output
is. Anything that could not be exercised is listed as unverified. The stage result carries it.

## learn

At the end of a feature or bugfix, when the `learn` setting is on: add a `Solution:` section to
the change description and to the final commit message. Three to six lines: the root cause or
the key decision, what was surprising, what to reuse next time. Run the unslop skill on the note
before it goes out. A lesson an earlier `Solution:` note already holds ships as a test or a check
in this change, not as a second note (`lessons-become-checks`). No file is added to the
repository; refine and diagnose find these with `git log --grep='Solution:'`.

Principles: `test-first`, `prove-it-works`, `simplest-solution`, `no-comments`,
`small-commits`, `docs-follow-code`, `check-versions`, `fan-out`, `change-through-git`,
`idempotent-steps`, `least-work`, `lessons-become-checks`, `tests-earn-their-place`.
