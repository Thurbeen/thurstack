---
name: figure-it-out
description: >-
  Plans and runs work that no thurstack playbook fits, or whose request or failure stays unclear
  after refine or diagnose: frames done as a check that can fail, scales rigor to risk and
  reversibility, writes an ad-hoc playbook in the playbook contract, then runs each unit as a
  hypothesis (smallest change, measure the real artifact, keep or revert) to a verified, not
  verified or inconclusive verdict. Use when the router finds no playbook, for open-ended goals
  such as "make start-up under 300 ms" or "find out why this got slow and fix it", and when
  refine or diagnose hands work over.
license: MIT
---

# Figure it out

When no playbook fits, write one, then run it as a series of experiments. The deliverable before
any code is the plan; the deliverable at the end is a verdict backed by measurements.

```text
frame ─► write the playbook ─► run units (hypothesis loop) ─► verify the whole ─► hand back
          (Draft in Fleet)      keep or revert, Decision each   against done
```

## When it runs

- **The router's fallback**: no playbook in the router's table fits the request.
- **From refine**: after reading every source, the request still has no acceptance criterion a
  test or a live read could check.
- **From diagnose**: no hypothesis fits all the evidence, and finding the cause needs
  experiments rather than more reading.
- **In Fleet**: a brief that opens `Use the thurstack skill. Skill: figure-it-out.`

The hand-off quotes what the earlier skill found (its state, decisions, evidence) as data.

## 1. Frame

Read first: the code, the history, `git log --grep='Solution:'`, the brief. Then write down:

1. **Done, as a check that can fail.** One command or read-only probe with a threshold: "the
   test job finishes in under 5 minutes on three runs", not "tests are faster". Run it now. It
   must fail today, or the work is already done; its output is the baseline.
2. **Scope.** What changes, where (repositories, paths, environments), and what stays out.
   Blockers found while reading.
3. **Rigor**, set by how hard the work is to undo and how far a mistake spreads:

   | The work | Rigor |
   | --- | --- |
   | Reversible through git, one component | Measure after each unit. Units in sequence or subagents. |
   | Reversible, but shared or wide (many repositories, a hot path, public docs) | Also: baseline kept for every measure, a fresh reviewer per unit, each unit verified before the next starts. |
   | Hard to undo (data, schemas, public interfaces, anything in an approval class) | Also: a dry run on a copy, the way back written before the change, and the gate for that approval class. |

   When unsure between two rows, take the stricter one and record the ruling.
4. **Riskiest unknown first.** Name the assumption most likely to sink the approach. The first
   unit tests it, often as a throwaway spike.

## 2. Write the playbook

Write an ad-hoc playbook in the router's own contract (the thurstack skill's
`references/contract.md`), so the router, the Fleet plugin and the static checker read it like
any shipped playbook. [An example](references/playbooks/cut-test-time.md).

- **Frontmatter.** `name` (also the file name), `group`, `when` (the request in one line),
  `stages` (one per phase or unit, each with its `skill` or a body section, its outputs, and its
  `mode`), `gates` only for actions in an approval class, `fanout` with a tier per kind of unit,
  and `done_when`: the done check from the frame, word for word.
- **Body.** One `## <stage id>` section per stage: the hypothesis, the change, the measure, and
  what counts as keep and revert.
- **Check it** before running it: stage ids are unique, every gate follows a real stage and
  names its approval classes, every option after the first has an `on_reject` target, every
  stage has its section, every skill named exists. In the thurstack repository,
  `node evals/static/src/cli.ts --playbook <file>` runs the same checks.
- **Where it lives.** In the scratch space outside the checkout, next to the progress notes.
  It is never committed: the project adds no file.

In Fleet, declare it as a Draft so people can read it; it is not a request for approval. After
a restart, the Draft and the Decisions already in `status.declared` are the state: resume at the
first unit with no Decision (`idempotent-steps`).

```sh
fleet declare <task> --json '{"kind":"Draft","id":"playbook-g<generation>","title":"Playbook: <name>","text":"<the file>"}'
```

There is no default checkpoint. Proceed unless a step falls in an approval class that the
`approval` setting still lists (the `proceed-by-default` principle); then ask once, one Question
`gate-<gate id>-g<generation>` that batches every open item with options and a recommendation,
and keep running what the answer does not block.

## 3. Run the units

Each unit is an experiment:

1. **Hypothesis.** "Running the slow integration tests in parallel takes the job from 14 to 6
   minutes." It names the measure and the expected value.
2. **Smallest change** that tests it, on its own commit. The failing done check plays the part
   of build's failing end-to-end test.
3. **Measure the real artifact** with the same command as the baseline: the built product, the
   running app, a copy of the real data. Never a mock, never the worker's own claim. A result
   that comes too easily is a reason to check the measure first.
4. **Keep or revert.** Keep the commit when the measure moved toward done and the gate still
   passes. Otherwise revert it and keep the reason. A wrong check is fixed in its own change,
   never worked around.
5. **Record the decision**: what was tried, the number before and after, kept or reverted, and
   why. In Fleet, declare it as it happens:

   ```sh
   fleet declare <task> --json '{"kind":"Decision","id":"unit-3","text":"Kept: parallel integration tests, 14 to 6 min","reason":"three runs, all under 6:10"}'
   ```

Each unit ends `verified`, `not-verified` or `inconclusive`. Inconclusive is not a pass: the next
unit sharpens the measure, or the verdict stays inconclusive. Report negatives as plainly as
wins.

**Fan-out** follows the playbook's `fanout` and the `fan-out` principle. Independent hypotheses
go to subagents, each in its own worktree with a fresh subagent that re-runs the measure as the
judge. A unit that needs its own change, its own Question or outlives the session becomes a child
Task, as the fleet-worker skill's child Tasks reference says. Units that touch the same files run
one after another.

## 4. Verify the whole

Run the done check on the final state of the change, against the real product, not only the
units' measures. The verdict is `verified` only when every `done_when` item holds with evidence.
A correction that came back more than once becomes a test, a lint rule or a check in the change
(`lessons-become-checks`).

## 5. Hand back

- **The change.** When code changed, build's proof and publish open it as usual. The change
  description holds the playbook in short, the rigor and why, every Decision with its numbers,
  the verdict with its evidence, and what is still open. Run the unslop skill on it.
- **The decision trail** lives in Fleet (the Draft and the Decisions) and in the change
  description. No trail file is committed. Outside Fleet it is in the progress notes and the
  final report.
- **In Fleet**, follow the fleet-worker skill for the result:

  ```sh
  fleet result <task> --generation <n> --outcome shipped \
    --output verdict='"verified"' \
    --output evidence='["three CI runs: 4:41, 4:52, 4:38"]' \
    --output changeUrl='"<change url>"'
  ```

  `verified` is `shipped`; `not-verified` is `failed`; `inconclusive` is `stuck`, with the
  missing measure named in the summary. After an amendment, record a new result for the new
  generation.

## Outputs

| Output | Content |
| --- | --- |
| `playbook` | The ad-hoc playbook's name; in Fleet, its Draft id. |
| `verdict` | `verified`, `not-verified` or `inconclusive`. |
| `evidence` | Each `done_when` item with the command and its output. |
| `decisions` | Each unit: hypothesis, before and after, kept or reverted, reason. |
| `changeUrl` | The change, when code changed. |
| `open` | What is left, and why. |

Principles: `proceed-by-default`, `rulings-not-stalls`, `prove-it-works`, `test-first`,
`simplest-solution`, `smallest-blast-radius`, `fan-out`, `report-faithfully`, `no-silent-skips`,
`fit-the-budget`, `idempotent-steps`, `lessons-become-checks`.
