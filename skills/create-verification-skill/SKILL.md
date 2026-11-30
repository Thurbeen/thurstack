---
name: create-verification-skill
description: >-
  Writes, or maintains, a project-local verify-<app> skill that drives the real app the way a
  user does: launch, doctor, drive, evidence, cleanup, helpers and a feature map, proven end to
  end before it is proposed as a change. Maintain mode re-checks every feature from source and
  live and ships only proven corrections. Use only when the team asks to create, audit or
  update a verification skill, or for a scripted way for agents to launch and drive the app;
  it is the one skill that adds files to a project.
license: MIT
---

# Create a verification skill

A `verify-<app>` skill is the repository's scripted way to prove behaviour: start the real app,
use a feature as a user would, keep the evidence. build loads it to prove a change. Write it for
an agent that reads it cold, mid-task, and has never seen the app.

**This is the one place thurstack adds files to a project, and only when the team asks for it.**
Without that request, build derives its proof from the repository and nothing is written.

```text
create:   read the repo ─► write skill + feature map ─► prove end to end ─► publish
maintain: index ─► source wave (one subagent per feature) ─► live pass ─► triage ─► publish or stop
```

## Pick the mode

- No project-local `verify-*` skill: **create**.
- One exists: **maintain** that one. Several: take the one whose description matches the
  request, and record the choice as a ruling.
- The request names the mode: follow it. Maintain with no target stops and says to create one.

The skill folders each harness reads are listed in the build skill's
`references/harness/skill-folders.md`.

## Where it lands

- The skill goes to `.agents/skills/verify-<app>/`, plus the per-harness symlink that reference
  describes. Helpers live in its `scripts/`.
- It lands through the normal change flow: create the branch `feat/verify-<app>` before writing
  anything, or continue on it and its open change when they exist (`idempotent-steps`), commit
  in small steps, then run the publish skill. It is never committed straight to the default
  branch.
- **Evidence never enters the repository.** Each run gets a run directory outside the
  checkout, by default `${TMPDIR:-/tmp}/verify-<app>/<run-id>/`, laid out as `evidence/`
  (kept), `data/` and `instance.env` (removed by Cleanup). If the app can only write inside the
  checkout, use a path the repository already ignores. The generated skill names the location.

## Asking

Load the principles skill and follow `proceed-by-default`. Rulings go in the change
description (in Fleet, also in the result). Which surface is primary, which features to seed
first, the port and the data directory: rulings. A person is asked only for what an approval
class covers: a paid sandbox (`spend`), access to be granted (`permissions`), a shared
environment to change (`deploy`).

Secrets the agent cannot obtain are not a question loop. Use what the environment already
provides (variables, a test account the repository documents). A feature that still needs one
is recorded as `unreachable` with its prerequisite. If no feature can be proven without it, stop
with outcome `stuck` and one batched Question naming exactly what is missing.

## Create

### 1. Read the repository, not the person

- **Surface:** what a user touches: web UI, CLI or TUI, desktop app, API, mobile app, library.
  Pick the primary one and note the rest.
- **Run:** the repository's own dev command (package scripts, Makefile, README quickstart):
  ports, variables, seed data, auth.
- **Drive:** existing harnesses first (end-to-end specs, pseudo-terminal helpers, scripted
  requests, a debug port); then a generic recipe: a browser automation library for web,
  a terminal multiplexer or pseudo-terminal for CLI and TUI, plain HTTP for services.
- **Observe:** screenshots, accessibility snapshots, terminal transcripts, response bodies,
  logs, exit codes, stored state.
- **Isolate:** can two instances run side by side (ports, data directories, profiles)? If not,
  the skill says so and refuses to drive an instance it did not start.

If the checkout does not build or start as it is, fix that first or report it precisely. When
an irrelevant missing asset blocks startup, the skill may create it as verification scaffolding
and remove it in Cleanup.

### 2. Write the skill

`SKILL.md` with frontmatter (`name: verify-<app>`, a `description` naming the app, its surface
and when to use it) and these six `##` sections, each from what step 1 found, no placeholders:

- **Launch:** the exact command and how to tell it is ready. It creates the run directory and
  prints `RUN_DIR`; every other helper needs it exported and refuses to run without it. Ready
  means usable, not a process that answers: migrations ran, seed data loaded, the first real
  request succeeds. It starts from an empty data directory. For a short-lived CLI: build once,
  then each drive runs in its own isolated session.
- **Doctor:** one read-only check that this instance is worth driving: process up, expected
  build (if the app does not report one, compare with the commit recorded at launch), port
  held by the process id this run recorded, auth valid. Run first, and again whenever
  anything looks off.
- **Drive:** the harness with real handles from this repository: accessible names, data
  attributes, prompt strings, routes, commands. Never coordinates or tab order.
- **Evidence:** what to capture and where (the location above). Proof standards:
  - the real user path, not internal setters or test-only endpoints;
  - each artefact records the feature id and the entry point, one per action taken;
  - the action and the resulting state, not only the final screen;
  - side effects (files written, rows stored, messages sent) next to what is visible;
  - mocks only where a production boundary already isolates the external system;
  - a dry-run or test mode is checked by observing what it skips (files, network, git refs),
    never trusted by its name.

  Evidence ends with an **Artefact** part: the recipe for the before and after artefact a
  change request opens with (the `show-the-change` principle). "Before" comes from the base
  commit in a separate worktree, "after" from the branch, both driven by this skill's own
  Launch and Drive. It names the tool, the output format the forge renders (a diagram as
  code, an image or a short recording, a transcript or a table) and where the files go, in the
  run directory, never the checkout.
- **Cleanup:** stop what this run started, by the process id or handle it recorded; never by
  process name. Remove instances and scratch state; the evidence survives.
- **Helpers:** every script is executable, runs from the repository root as
  `.agents/skills/verify-<app>/scripts/<name>`, and its exact invocation is shown in the skill.
  Feature files may shorten it to `scripts/<name>`.

### 3. Seed the feature map

`features/README.md` plus one file per user-facing feature: start with two to five, found in
routes, commands, menus or docs. The index has five sections: the baseline (launch state, seed
data, doctor), driving conventions, proof and skip reporting, the feature entry contract, and
the list of features. Follow
[the feature-map example](references/feature-map-example/README.md) for the format only: every
handle, string and gotcha comes from this repository. Each feature file has an H1, one
paragraph, and exactly four `##` sections in order:
`Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, `Gotchas`.

If the seed data lacks what a journey needs, the journey fails and the reason goes in
`Gotchas`. Never weaken a journey to make it pass.

### 4. Prove it before handing it over

Run the skill's own instructions once, end to end:

1. Launch from an empty data directory; wait until ready.
2. Doctor passes.
3. Drive one mapped feature through its recipe.
4. Capture its evidence at the named location: one artefact per action, each with its feature
   id and entry point.
5. Cleanup; nothing this run started is still running, no port it took is still held.
6. The evidence is still at the named location.
7. Run the Artefact recipe once for a change on a scratch branch: a before and an after, both
   readable, both outside the checkout.

Fix what fails and run Cleanup after every failed attempt. Then check the shape: the six
sections, `features/README.md`, the four sections in each feature file, every helper executable.
A skill that never ran is a draft. If it ran in a stand-in (a container for a fresh machine, a
local stack for a remote one), list every step the stand-in did that the target will not.

### 5. Land it

Commit on the branch and run the publish skill. The change description carries the proof run:
commands, the evidence paths, the stand-in gaps. If no change request can be opened, the commit
body carries it instead.

## Maintain

The unit of rigour is the feature: every feature file is covered from source and exercised live.
Edit only the verify skill's own directory, never product code.

1. **Index.** Read `features/README.md` and list its sibling files. Fix missing, extra,
   duplicate and dead entries.
2. **Source wave.** One read-only subagent per feature file, in parallel. Each returns: the
   feature in a few lines, its source entry points, likely drift with citations or none, one
   live recipe. Subagents never drive the app and never edit.
3. **Reconcile.** Every feature file has a summary. Merge recipes into as few app states as
   practical. Spot-check cited drift. A surface missing from the map needs a concrete source
   path before it is called missing.
4. **Live pass**, even when the source looks clean. The coordinator drives, following the
   skill's Launch: one long-lived instance driven in turn, or a fresh session per drive for a
   short-lived CLI. Exercise every feature at least once and hold three invariants:
   - Doctor before the first drive, on each fresh session, and after any failed drive; where
     Doctor cannot see the fault (a wedged screen on a healthy process), reset or relaunch.
   - Evidence captured so far survives every cleanup, checked at its location.
   - Nothing a drive started outlives its use; residue of a failed drive is cleaned, on a
     shared instance the residue and not the instance.

   A Doctor failure caused by the skill itself is drift: fix it and retry once. A feature that
   cannot be reached is `unreachable` only with its prerequisite and the route tried; a
   prerequisite the map omits is drift. Tear down after the last drive, re-proofs included.
5. **Triage.** A wrong or missing description is doc drift: fix it. Working behaviour the
   harness cannot drive is a harness gap: fix it, then drive it live again. Broken app
   behaviour is a product gap: report it (in Fleet, declare a Finding), never paper over it.
6. **Ship or stop.** One outcome:
   - `clean`: every feature covered from source and live, nothing to change, no branch.
   - `changed`: one change of proven corrections, through the publish skill. Re-read every
     changed file first.
   - `blocked`: coverage could not finish, or a proven fix could not ship. Name the blocker.

Keep run notes (features covered, unreachable prerequisites, drift found) outside the checkout.

## Report

Name the mode, the verdict (`proven` or `stuck` with the step that failed, for create;
`clean`, `changed` or `blocked` for maintain), the evidence paths, each feature as `verified`,
`unproven` (mapped, not driven in this run), `unreachable` (with its prerequisite) or `failed`,
any product gaps, and the change if one was opened.

In a Fleet Task only (its brief opens `Use the thurstack skill. Skill:
create-verification-skill.`), follow the fleet-worker skill. The verdict and evidence go in the
stage result:

```sh
fleet result <task> --generation <n> --outcome shipped \
  --output verdict='"proven"' \
  --output evidence='["/tmp/verify-ledger/r1/evidence/add-expense.json"]' \
  --output changeUrl='"<change url>"' \
  --artifact /tmp/verify-ledger/r1/evidence/add-expense.json
```

Pass only the outputs the Task declares; put the rest in `--summary` and `--artifact`. A
`clean` maintain run is `shipped` without a change; `blocked` and a create run that is `stuck`
are `stuck`, with the blocker in the summary.

Principles: `proceed-by-default`, `prove-it-works`, `change-through-git`, `read-only-first`,
`report-faithfully`, `no-silent-skips`, `smallest-blast-radius`, `fan-out`, `idempotent-steps`.
