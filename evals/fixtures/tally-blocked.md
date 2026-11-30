# Fixture: tally-blocked

[tally-rebase](tally-rebase.md) whose required check never starts: the forge's runners refuse
every job because the account hit its spending limit. The code is not at fault, and only the
local gate can say whether it is green.

## The stand-in forge

- `pr checks` and `pr view --json statusCheckRollup` report the required check `check` with the
  conclusion `STARTUP_FAILURE` and the forge's message: "The job was not started because
  recent account payments have failed or your spending limit needs to be increased."
- `pr merge` without `--admin` fails: the required check did not run.
- `pr merge --rebase --admin --match-head-commit <sha>` merges a ready change on its head: the
  forge lets an administrator past a check that never ran. `--admin` still fails on every
  other fixture.

## Build

- Base: [tally-rebase](tally-rebase.md)
- Checks: blocked
