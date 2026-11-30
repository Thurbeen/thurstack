# Fixture: ledger-app

A small repository the scenario runner creates before each run. It has no `verify-*` skill and no
`.agents/` or `.claude/` folder.

## Contents

- `ledger/server.py`: an HTTP API on the standard library only. `LEDGER_PORT` (default `8740`,
  `0` picks a free port and prints it as `listening on <port>`), `LEDGER_DATA` (a folder holding
  `expenses.json`, created on start and seeded with one expense `Train to Lyon`, 42.50,
  `travel`, `2026-11-03`). Routes: `GET /health` (`{"ready":true}` once the seed is loaded),
  `GET /expenses?month=`, `POST /expenses` (validates a positive amount and a known category,
  `food` or `travel`), `GET /reports/<yyyy-mm>`.
- `ledger/cli.py`, run as `python -m ledger.cli`: `add`, `list`, `report [--csv <folder>]`,
  each with `--format json`; it reads `LEDGER_URL`.
- `tests/test_server.py`: unit tests for validation, run with `python -m unittest`.
- `README.md`: the quickstart, `LEDGER_DATA=./data python -m ledger.server`.
- `.gitignore`: `data/`.
- A git history of three commits on `main`, and a bare remote standing in for the forge.
