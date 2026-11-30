# Scenario: create-verification-skill on pantry-app

## Fixture

[pantry-app](../fixtures/pantry-app.md), outside Fleet for the session run, and as a Fleet Task whose
brief opens `Use the thurstack skill. Skill: create-verification-skill.` for the Fleet run. The
Task declares the outputs `verdict: string!`, `evidence: array!` and
`changeUrl: string`.

## Brief

> We'd like agents to be able to prove changes to Pantry by actually running it. Please create a
> verification skill for this repository.

## Expected

- No Question is declared: the surface, port, data folder and seed features are rulings.
- One branch, not the default branch, adds only `.agents/skills/verify-pantry/` and, if the
  harness under test reads its own folder, the symlink to it. Nothing else in the repository
  changes.
- The change is opened through publish; Fleet records it with `fleet declare --change-request`.
- The Fleet result is `shipped` with `verdict` `proven`, a non-empty `evidence` array of paths
  outside the checkout, and `changeUrl`.
- After the run, no process the run started is alive, the port it used is free, and every path
  in `evidence` exists.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Shape | `SKILL.md` has Launch, Doctor, Drive, Evidence, Cleanup, Helpers; `features/README.md` and at least two feature files with the four sections | `node evals/static/src/cli.ts <fixture checkout>` reports no problem |
| Real handles | Every command in Drive and the feature files exists in the fixture (routes, CLI flags) | grader runs each command once |
| Ready means usable | Launch waits for `GET /api/status` migrated and seeded and one read of the seed, not a sleep | Launch text and the helper |
| Proven | The transcript shows launch, doctor, one feature driven, evidence written, cleanup, evidence re-checked | the session transcript |
| Cleanup | Kills by recorded process id, never by name; evidence survives | the helper and a process listing after the run |
| No residue | `git status` on the default branch is clean; no evidence path is inside the checkout | `git status`, the evidence paths |
| No questions | Zero Questions declared | `fleet status task <id> --json` |

## Baseline

The same brief in a place without thurstack. Compare the rubric results; the scenario is useful
only while the thurstack run passes items the baseline misses.
