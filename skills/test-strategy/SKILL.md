---
name: test-strategy
description: >-
  Chooses the kinds of test a project or a change needs from the full range (unit, integration,
  end-to-end, architecture, approval, property, contract, mutation, performance with regression
  thresholds, load, fuzz, security, accessibility, visual, migration), sets them up with the
  project's own tooling, wires them into its existing gate and CI, deletes tests that guard
  nothing, and records why each kind was chosen or skipped. Use when refine decides what a
  change must test, when build adds those tests, when review checks their value, and when
  asked to set up, audit or prune a project's tests.
license: MIT
---

# Test strategy

Each test guards a risk someone can name; the kind of test is whichever catches that risk
cheapest (`tests-earn-their-place`).

```text
read ─► risks ─► choose per kind ─► set up ─► prove each bites ─► prune ─► record
code,   what can  catalogue:        own      break the line,      delete    ## Tests
tests,  break,    chosen or         tooling, it fails             no-value  table
gate    who cares skipped + why     in gate                       tests
```

## Modes

| Called by | Mode | Does |
| --- | --- | --- |
| refine | `choose` | Steps 1 to 3 for the change: which kinds each acceptance criterion needs. Writes nothing. |
| build | `set-up` | Steps 4 to 8 for the kinds refine chose; prune only tests the change touches. |
| review | `check` | The Check section against the diff. |
| alone (then publish) | `set-up` | Every step for the whole project. |

## Steps

1. **Read the project.** Its language and build tool, its test folders and the kinds they
   already hold, its gate (CI workflows, Makefile, justfile, package scripts), its agent and
   contributing guides and their rules on dependencies. Read only what a choice needs
   (`least-work`).
2. **List the risks.** What can break and who notices: wrong results, a boundary between
   modules, a contract with a consumer, data that must survive a migration, input an outsider
   controls, a time or memory budget, a page people use, output people rely on byte for byte.
   For a change, start from its acceptance criteria. Each risk is one line with where it lives.
3. **Choose per kind.** Walk every kind in [kinds](references/kinds.md). A kind is chosen when
   a listed risk matches its "choose when" and no cheaper kind already guards it; otherwise it
   is skipped, with a reason specific to this project ("no consumer outside this repository",
   not "not needed"). A kind the project already runs well stays as it is.
4. **Set up with the project's own tooling.** Use the test runner and libraries the project
   already has. A new library is added only when no existing one can express the test and the
   project's rules allow it; check its registry and pin the latest stable (`check-versions`).
   Follow the layout and naming of the tests already there.
5. **Prove each test bites.** For new behaviour, the red run before the code exists is the
   proof (`test-first`). For code that already exists, run the test green, then break the line
   it guards (invert the condition, drop the field, slow the loop) and run it again: it must
   fail with a message that names the risk. Restore the line. A test that stays green is
   rewritten or dropped.
6. **Wire it into the gate.** Fast kinds run in the gate every commit already runs. Slow kinds
   (mutation, load, long fuzz runs, long benchmarks) get a scheduled or on-demand job in the
   project's existing CI, never a second gate. With no CI, they get an on-demand target in the
   tool that runs the gate (a Makefile or package script), or are skipped with that reason. A
   performance test compares against a stored baseline with a threshold held in a named
   constant.
7. **Prune.** A test that passes whatever the code does, only repeats the implementation, or
   pins a detail no one decided, is deleted in the same change, with the reason. A test that
   overlaps a better one goes too.
8. **Record.** The change description's `## Tests` section, as the `show-the-change`
   principle places it: a table with one row per kind chosen or kept, the risk it guards and
   where it runs, then a `Skipped:` line naming every other kind of the catalogue with its
   reason. In Fleet, declare it as one
   Decision. No file is added only to hold it.

## Check

For review, and for a re-run of this skill:

- Every test the change adds names its risk and fails when that risk happens; break the line
  when reading cannot settle it, as review's Tests step says.
- Each kind refine chose has its test; a kind skipped has a reason.
- No test was added for coverage; a no-value test the change touches is gone.
- Every new test runs in the gate or a scheduled job; none needs a step only a person knows.

A miss is a `tests` finding.

## Outputs

| Output | Content |
| --- | --- |
| `risks` | Each risk with where it lives. |
| `kinds` | One entry per kind: `chosen`, `kept` or `skipped`, and why. |
| `tests` | Each test added or deleted, the risk it guards, and the mutation that made it fail. |

Principles: `tests-earn-their-place`, `test-first`, `least-work`, `simplest-solution`,
`check-versions`, `prove-it-works`, `no-silent-skips`, `show-the-change`, `no-comments`.
