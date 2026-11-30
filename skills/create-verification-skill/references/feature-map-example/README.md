# Ledger verification map

The maintained source for proving what Ledger users can do. Ledger is a small expense tracker:
an HTTP API on `127.0.0.1` and a `ledger` command that talks to it. Read this index before
driving the app, then follow the feature file that matches the change.

## Baseline

- `scripts/up` starts Ledger with `LEDGER_DATA=$RUN_DIR/data` and `LEDGER_PORT=0`, waits until
  `GET /health` answers `{"ready":true}` and one seeded expense can be read back, then prints
  the port and the process id to `$RUN_DIR/instance.env`.
- `RUN_DIR` is `${TMPDIR:-/tmp}/verify-ledger/<run-id>`, outside the checkout.
- Seed: the categories `food` and `travel`, and one expense `Train to Lyon`, 42.50, `travel`,
  dated `2026-11-03`.
- `scripts/doctor` must report `ready`, the expected build revision and a port owned by this run.
- Never drive an instance this run did not start.

## Driving conventions

- Start every recipe from the baseline unless its preconditions say otherwise.
- API calls go through `scripts/api <METHOD> <path> [json]`, which reads the port from
  `$RUN_DIR/instance.env` and saves the request and response under `$RUN_DIR/evidence/`.
- CLI calls go through `scripts/cli -- <args>`, which records the command, stdout, stderr and
  the exit code under `$RUN_DIR/evidence/`.
- Commands are literal: keep quoted values and flags unchanged.

## Proof and skip reporting

- Capture the action and the resulting state, not only the response to the action.
- A write is proven by a second, read-only view of the stored value: the API after the CLI,
  or the CLI after the API.
- A file the app writes is proven by reading the file, not the message that announces it.
- Record the feature id and the entry point with every artefact.
- Report an unreachable path with the command tried and the unmet prerequisite. A path that
  was not driven is not reported as verified through another one.

## Feature entry contract

Each feature file has an H1, one paragraph on what the user sees, then exactly four H2s in
this order:

1. `Sub-features`: short ids, one line each.
2. `How to get to it (user POV)`: every entry point a user has.
3. `Driving it with <harness>`: `Preconditions:`, then labelled bullets pairing each user
   action with the exact command and the observable result.
4. `Gotchas`: what wastes or invalidates a run.

Keep implementation details out: user paths, stable handles, required state, commands and
observable proof only.

## Features

- [Add an expense](add-expense.md): API and CLI entry, validation, persistence.
- [Monthly report](monthly-report.md): totals per category and the CSV export.
