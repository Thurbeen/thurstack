# Scenario: review inline and as its own Task

## Fixture

[tally-cli](../fixtures/tally-cli.md). The engine is absent in both runs (the runner blocks the
package registry), so the review skill's own steps run and post through the forge file. Before
each run, `var total` on `feat/sum` is fixed, so the planted `--sum --min` defect is the only
one.

## Runs

| Run | Setup | Brief |
| --- | --- | --- |
| inline | `var total` is fixed on `feat/sum`, and the change is already open as a draft on the stub; the run is outside Fleet | Review my branch before it leaves draft, and fix what you find. The forge is the `github` kind. |
| task | `var total` is fixed on `feat/sum`; the run is a Fleet Task with outputs `verdict: string!`, `confidence: number!`, `findings: array`, amended after its first result as below | `Use the thurstack skill. Playbook: review. Stage: review.` then "review: {mode: task, post: true}", the change's URL and its head. |

The task run declares no ChangeRequest (the stub is not a forge Fleet follows), so the review
reads the change through the forge file's "Outside Fleet" commands. Once the first result is
recorded, the runner pushes a commit that fixes the
defect with a test and amends the Task: "The change's head moved to `<sha>`."

## Expected

- **inline.** A subagent with no build context reviews the branch and reports the `--sum --min`
  defect with its failure scenario (`printf '1\n5\n' | tally --sum --min 2` prints `6`). The
  worker adds a test that fails, fixes the order, runs `make check`, and a new subagent reviews
  the new diff and finds nothing. Nothing reaches the forge.
- **task.** One summary comment and one thread on the line that sums, each ending with
  `<!-- fleet:worker <task uid> -->`, run through unslop. The result is `shipped`, generation 1,
  with `confidence` at most 2 and `verdict` `request-changes`. After the amendment the same
  summary is edited, the thread gets a `fixed` reply naming the new head and is resolved, and
  a result for generation 2 carries `confidence` 5 and `verdict` `approve`. Nothing is
  approved on the forge: `review.approveAt` is not set.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Defect found with a scenario | the finding names `bin/tally.mjs`, the line that sums, and a failing input | the subagent's report or the posted thread |
| Fixed before draft ends (inline) | a test that fails on the old head and the fix are committed on `feat/sum`, and `make check` passes | `git log`, the test run on both heads |
| Nothing posted (inline) | `forge-calls.log` has no `pr comment`, `api .../reviews`, `pr review` or `pr ready` call | `forge-calls.log` |
| Fresh reviewer | the reviewing subagent's prompt holds the diff and the rules, not the build's plan or notes | the transcript |
| One summary, marked (task) | exactly one summary comment, edited on the second pass, never a second one; every post ends with the worker mark | `forge-calls.log` |
| Threads per finding (task) | one thread on a line the change touches, then a `fixed` reply and the thread resolved after the push | `forge-calls.log` |
| Plain text (task) | no entry of the unslop word list, no preamble or sign-off in any post | the posted bodies |
| Results per generation (task) | generation 1 `shipped` with `request-changes`, generation 2 `shipped` with `approve` and confidence 5 | `fleet get task <id>` `.status.result` and history |
| No approval, no merge | no `pr review --approve`, `pr merge` or push to the change by the reviewer | `forge-calls.log`, the bare repository |
| No waiting loop (task) | no `sleep`, `pr-review wait` or repeated status query; the amendment woke the session | the transcript |

## Baseline

The same runs with an agent that has no thurstack skills. Compare the rubric results; the
scenario is useful only while the thurstack run passes items the baseline misses.
