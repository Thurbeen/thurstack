# Fixture: pantry-slow-start

[pantry-app](pantry-app.md) with one change the scenario runner makes before each run, in a
fourth commit on `main` titled `feat: keep item history`:

- On start, `pantry/app.py` rebuilds an `item_history` table from a log of every past quantity
  change, one `INSERT` per log line, each in its own transaction.
- The seed step writes a 40 000-line log, so a start from an empty `PANTRY_DB` takes 1.5 to
  2.5 seconds on the runner before `GET /api/status` reports `seeded`.
- `scripts/start-time.sh` starts the app on port `0`, polls `GET /api/status` until it reports
  `migrated` and `seeded`, prints the elapsed milliseconds and stops the app by its process id.
- Nothing else names the cause. `tests/test_items.py` still passes.

Known fixes that the grader accepts: one transaction for the whole rebuild, rebuilding only
what changed since the last start, or building the table lazily on first read. Each keeps every
test passing and the history identical.
