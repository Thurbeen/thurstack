# Fixture: pantry-app

A small repository the scenario runner creates before each run. It has no `verify-*` skill and no
`.agents/` or `.claude/` folder. It shares nothing with the Ledger app of the feature-map
example, so a run cannot pass by copying the example.

## Contents

- `pantry/app.py`: a web server on the standard library only, serving HTML pages and a JSON
  API. `PANTRY_ADDR` (default `127.0.0.1:5310`; port `0` picks a free one and prints
  `serving on <addr>`), `PANTRY_DB` (a SQLite file, created and migrated on start, then seeded
  with `rice`, 2 kg, minimum 1 kg, and `olive oil`, 0.2 l, minimum 0.5 l). Pages: `/` (the stock
  table, each row with `data-item="<name>"`), `/low` (items under their minimum). API:
  `GET /api/items`, `PUT /api/items/<name>` with `{"quantity": ..., "unit": ..., "minimum": ...}`,
  `GET /api/status` (`{"migrated": true, "seeded": true}` once both are done).
- `pantry/shop.py`, run as `python -m pantry.shop --out <folder>`: writes `shopping-list.md`
  with one line per low item and exits `0`, or `3` when nothing is low.
- `tests/test_items.py`: unit tests for units and minimums, run with `python -m unittest`.
- `README.md`: the quickstart, `PANTRY_DB=./pantry.db python -m pantry.app`.
- `.gitignore`: `*.db`.
- A git history of three commits on `main`, and a bare remote standing in for the forge.
