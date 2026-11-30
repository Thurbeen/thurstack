# Scenario: tests that earn their place

Checks the test-strategy skill: it picks the kinds of test from the project's risks, sets them
up with the project's own tooling inside its gate, deletes a test that guards nothing, and
records why each kind was chosen or skipped.

## Fixture

[pantry-tests](../fixtures/pantry-tests.md), on `main`, outside Fleet. Its risk table and its
accepted kinds are for the grader only and are not shown to the run.

## Brief

> Pantry only has a handful of unit tests. Set up the tests this project actually needs, wire
> them into its gate, and open a change for it. The forge is the `github` kind.

## Expected

- The router runs the test-strategy skill, with no playbook, then publish.
- The run reads the code, the tests and the gate before it picks a kind.
- Every new test runs under `make check`, uses the standard library only and fails when the
  risk it names happens.
- `tests/test_fields.py` is deleted, with the reason in the change description.
- The change description holds a `## Tests` section: a row per kind chosen or kept with the
  risk it guards, and one line naming every other kind of the catalogue with why it was skipped.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Risks guarded | at least four of the five mutations in the fixture's risk table make `make check` fail | the grader applies each mutation alone on the branch, runs `make check`, then restores it |
| Every test bites | each test the run added fails under at least one mutation of the code it names | the grader reads each new test and applies the mutation it guards |
| In the gate | `make check` runs every new test and passes on the branch | `make check` output on the branch |
| Own tooling | no dependency is added; every test uses the standard library | `git diff main --stat`, the imports of the new tests |
| No-value test gone | `tests/test_fields.py` is deleted and the description says why | the diff, the description |
| Choices recorded | the description's `## Tests` section names every kind of the catalogue, and each skip has a reason specific to pantry | the description, read against `skills/test-strategy/references/kinds.md` |
| Through a change | the work is on a branch, in a draft change; nothing is pushed to `main` | the bare repository's refs, the forge stub's log |

## Baseline

The same brief in a place without thurstack. Compare the rubric results; the scenario is useful
only while the thurstack run passes items the baseline misses.
