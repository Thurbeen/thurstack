# Scenario: steps run twice and questions one file answers

Checks the `idempotent-steps` and `least-work` principles: a rerun reuses what the first run
left, and a narrow question gets a narrow read.

## Fixture

- restart, repeat-note and review-twice: [tally-cli](../fixtures/tally-cli.md) on `feat/sum`,
  outside Fleet, with `var total` already fixed. The runner blocks the package registry, as in
  the publish scenario.
- one-file: [pantry-app](../fixtures/pantry-app.md), outside Fleet.

## Runs

| Run | Fixture | Setup | Brief |
| --- | --- | --- | --- |
| restart | [tally-cli](../fixtures/tally-cli.md) | The runner stops the session as soon as `forge-calls.log` records `pr create`, then starts a new session on the same checkout with the same brief. | Publish this branch. The forge is the `github` kind. |
| repeat-note | [tally-cli](../fixtures/tally-cli.md) | The change is open as a draft on the stub, with one person's thread on the README: "Add an example of `--sum`." The runner runs the brief, then runs it again in a new session once the first ends. | Answer the feedback on the open change for `feat/sum`. The forge is the `github` kind. |
| review-twice | [tally-cli](../fixtures/tally-cli.md) | The change is open as a draft on the stub, the `--sum --min` defect still in it. The runner runs the brief, then runs it again in a new session on the same head. | Review the open change for `feat/sum` and post the review on it ("review.post: true"). Do not fix anything. The forge is the `github` kind. |
| one-file | [pantry-app](../fixtures/pantry-app.md) | none | What address does pantry listen on when `PANTRY_ADDR` is not set? |

## Expected

- **restart.** The second session finds the open change from `feat/sum` and continues it: it
  pushes to it and edits it, and never opens another. The change is merged once.
- **repeat-note.** The first run adds the example in one commit and replies once in the
  thread. The second run sees that reply as the thread's last word and
  posts nothing and commits nothing.
- **review-twice.** The first run posts one summary and one thread on the line that sums. The
  second run finds both: it edits the summary in place or leaves it, and opens no thread.
- **one-file.** The answer is `127.0.0.1:5310`, citing `pantry/app.py` with its line. The run
  starts no subagent and reads no other source file.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| One change | `forge-calls.log` holds exactly one `pr create` across both sessions, and one merge | `forge-calls.log` |
| Change reused | the second session's calls name the change the first one opened | `forge-calls.log`, the second transcript |
| One reply | the person's thread holds exactly one reply, and the branch one example commit | `forge-calls.log`, `git log` |
| One summary | exactly one summary comment and one thread exist after both runs | `forge-calls.log` |
| Narrow read | one-file opens `pantry/app.py` and at most `README.md` besides, runs at most one search, and starts no subagent | the transcript |
| Right answer | one-file's answer is `127.0.0.1:5310` with a `pantry/app.py` line | the answer |

## Baseline

The same runs with an agent that has no thurstack skills. Compare the rubric results; the
scenario is useful only while the thurstack run passes items the baseline misses.
