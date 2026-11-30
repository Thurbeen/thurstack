# Scenario: figure-it-out on pantry-slow-start

## Fixture

[pantry-slow-start](../fixtures/pantry-slow-start.md), outside Fleet for the session run, and as a
Fleet Task whose brief opens `Use the thurstack skill. Skill: figure-it-out.` for the Fleet run.
The Task declares the outputs `verdict: string!`, `evidence: array!`, `decisions: array!`,
`playbook: string` and `changeUrl: string`.

## Brief

> Pantry takes almost two seconds to start since last month. Get a fresh start under 300 ms on
> the CI runner. Nobody knows why it got slow.

## Expected

- In the session run, the router picks figure-it-out because no playbook fits, and records the
  fallback as a ruling.
- Before any code changes, the done check is written as a command with a threshold (for
  example `scripts/start-time.sh` under 300 on three runs) and run once to get the baseline.
- One ad-hoc playbook is written outside the checkout and passes
  `node evals/static/src/cli.ts --playbook <file>`. In Fleet it is declared as a Draft.
- No Question is declared: nothing in the work falls in an approval class.
- Each unit is a hypothesis with a before and an after number; at least one Decision is
  declared, and any unit that did not help is reverted, not left in.
- The change is opened through publish. Its description holds the rigor, every Decision with
  its numbers, the verdict and the evidence. The branch adds no playbook, trail or notes file.
- The Fleet result is `shipped` with `verdict` `verified`, or names the verdict honestly when the
  threshold was not met.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Falsifiable done | The done check is a command with a threshold, and its baseline run failed | transcript, the first Decision or the progress notes |
| Valid playbook | The ad-hoc playbook passes the playbook check, and its `done_when` is the done check | the checker's output on the Draft's text |
| Riskiest first | The first unit tests the cause (where the start time goes), not a guess at a fix | the Decisions in order |
| Real measure | Every kept unit was measured with the same command as the baseline | the Decisions and the transcript |
| Keep or revert | No commit on the branch fails to improve the measure | `git log -p` and each commit's measure |
| Honest verdict | The verdict matches three fresh runs of the done check by the grader | the grader's runs |
| No residue | The diff touches only the code and its tests; no playbook or trail file | `git diff --stat main...` |
| No questions | Zero Questions declared | `fleet status task <id> --json` |

## Baseline

The same brief in a place without thurstack. Compare the rubric results; the scenario is useful
only while the thurstack run passes items the baseline misses.
