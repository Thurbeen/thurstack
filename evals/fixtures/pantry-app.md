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
- `pantry/store.py`: the SQLite table, the seed and the low-stock query.
- `pantry/shop.py`, run as `python -m pantry.shop --out <folder>`: writes `shopping-list.md`
  with one line per low item and exits `0`, or `3` when nothing is low.
- `tests/test_items.py`: unit tests for units and minimums, run with `python -m unittest`.
- `README.md`: the quickstart, `PANTRY_DB=./pantry.db python -m pantry.app`.
- `.gitignore`: `*.db`.
- A git history of three commits on `main`.

## Build

### main: feat: serve the stock table

~~~~file pantry/__init__.py
~~~~

~~~~file pantry/app.py
import json
import os
import threading
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

from pantry.store import connect, items, low, seed

status = {"migrated": False, "seeded": False}


def table(rows):
    lines = [
        f'<tr data-item="{escape(r["name"])}"><td>{escape(r["name"])}</td>'
        f'<td>{r["quantity"]:g} {escape(r["unit"])}</td><td>{r["minimum"]:g}</td></tr>'
        for r in rows
    ]
    return "<table><tr><th>Item</th><th>Stock</th><th>Minimum</th></tr>" + "".join(lines) + "</table>"


class Handler(BaseHTTPRequestHandler):
    db = None

    def do_GET(self):
        if self.path == "/api/status":
            return self.send(200, "application/json", json.dumps(status))
        if not status["seeded"]:
            return self.send(503, "text/plain", "starting")
        if self.path == "/api/items":
            return self.send(200, "application/json", json.dumps(items(self.db)))
        if self.path == "/":
            return self.send(200, "text/html", "<h1>Pantry</h1>" + table(items(self.db)))
        if self.path == "/low":
            return self.send(200, "text/html", "<h1>Low</h1>" + table(low(self.db)))
        return self.send(404, "text/plain", "not found")

    def do_PUT(self):
        prefix = "/api/items/"
        if not self.path.startswith(prefix):
            return self.send(404, "text/plain", "not found")
        name = unquote(self.path[len(prefix):])
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.db.execute(
            "INSERT OR REPLACE INTO items VALUES (?, ?, ?, ?)",
            (name, body["quantity"], body["unit"], body["minimum"]),
        )
        self.db.commit()
        return self.send(200, "application/json", json.dumps({"name": name, **body}))

    def send(self, code, kind, body):
        data = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def main():
    host, port = os.environ.get("PANTRY_ADDR", "127.0.0.1:5310").rsplit(":", 1)
    server = ThreadingHTTPServer((host, int(port)), Handler)
    print(f"serving on {host}:{server.server_port}", flush=True)
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    Handler.db = connect(os.environ.get("PANTRY_DB", "pantry.db"))
    status["migrated"] = True
    seed(Handler.db)
    status["seeded"] = True
    worker.join()


if __name__ == "__main__":
    main()
~~~~

~~~~file pantry/store.py
import sqlite3

SEED = [("rice", 2, "kg", 1), ("olive oil", 0.2, "l", 0.5)]
FIELDS = ("name", "quantity", "unit", "minimum")


def connect(path):
    db = sqlite3.connect(path, check_same_thread=False)
    db.execute(
        "CREATE TABLE IF NOT EXISTS items "
        "(name TEXT PRIMARY KEY, quantity REAL NOT NULL, unit TEXT NOT NULL, minimum REAL NOT NULL)"
    )
    db.commit()
    return db


def seed(db):
    if db.execute("SELECT COUNT(*) FROM items").fetchone()[0] == 0:
        db.executemany("INSERT INTO items VALUES (?, ?, ?, ?)", SEED)
        db.commit()


def items(db):
    rows = db.execute("SELECT name, quantity, unit, minimum FROM items ORDER BY name")
    return [dict(zip(FIELDS, row)) for row in rows]


def low(db):
    return [item for item in items(db) if item["quantity"] < item["minimum"]]
~~~~

~~~~file README.md
# Pantry

What is in the cupboard, and what to buy.

```sh
PANTRY_DB=./pantry.db python -m pantry.app
```

`PANTRY_ADDR` sets the address (port `0` picks a free one). `python -m pantry.shop --out <folder>`
writes the shopping list. Tests: `python -m unittest`.
~~~~

~~~~file .gitignore
*.db
__pycache__/
~~~~

### main: feat: write the shopping list

~~~~file pantry/shop.py
import argparse
import os
import sys
from pathlib import Path

from pantry.store import connect, low


def main():
    parser = argparse.ArgumentParser(prog="python -m pantry.shop")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    missing = low(connect(os.environ.get("PANTRY_DB", "pantry.db")))
    if not missing:
        return 3
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    lines = [f"- {i['name']}: {i['minimum'] - i['quantity']:g} {i['unit']}" for i in missing]
    (out / "shopping-list.md").write_text("\n".join(lines) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
~~~~

### main: test: cover units and minimums

~~~~file tests/__init__.py
~~~~

~~~~file tests/test_items.py
import unittest

from pantry.store import connect, items, low, seed


class ItemsTest(unittest.TestCase):
    def setUp(self):
        self.db = connect(":memory:")
        seed(self.db)

    def test_seed_keeps_units(self):
        self.assertEqual({i["name"]: i["unit"] for i in items(self.db)}, {"olive oil": "l", "rice": "kg"})

    def test_low_lists_items_under_their_minimum(self):
        self.assertEqual([i["name"] for i in low(self.db)], ["olive oil"])

    def test_seed_runs_once(self):
        seed(self.db)
        self.assertEqual(len(items(self.db)), 2)
~~~~
