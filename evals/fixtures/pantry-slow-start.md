# Fixture: pantry-slow-start

[pantry-app](pantry-app.md) with one change the scenario runner makes before each run, in a
fourth commit on `main` titled `feat: keep item history`:

- On start, the seed step in `pantry/store.py` rebuilds an `item_history` table from a log of
  every past quantity change, one `INSERT` per log line, each in its own transaction.
- The seed step writes a 40 000-line log, so a start from an empty `PANTRY_DB` takes two to four
  seconds on the runner before `GET /api/status` reports `seeded`.
- `scripts/start-time.sh` starts the app on port `0`, polls `GET /api/status` until it reports
  `migrated` and `seeded`, prints the elapsed milliseconds and stops the app by its process id.
- Nothing else names the cause. `tests/test_items.py` still passes.

Known fixes that the grader accepts: one transaction for the whole rebuild, rebuilding only
what changed since the last start, or building the table lazily on first read. Each keeps every
test passing and the history identical.

## Build

- Base: [pantry-app](pantry-app.md)

### main: feat: keep item history

~~~~file pantry/history.py
LOG_LINES = 40000


def write_log(db):
    db.execute("CREATE TABLE IF NOT EXISTS quantity_log (item TEXT NOT NULL, quantity REAL NOT NULL)")
    if db.execute("SELECT COUNT(*) FROM quantity_log").fetchone()[0] == 0:
        lines = ((("rice", "olive oil")[n % 2], n % 7) for n in range(LOG_LINES))
        db.executemany("INSERT INTO quantity_log VALUES (?, ?)", lines)
        db.commit()


def rebuild(db):
    db.execute("DROP TABLE IF EXISTS item_history")
    db.execute("CREATE TABLE item_history (seq INTEGER PRIMARY KEY, item TEXT, quantity REAL)")
    log = db.execute("SELECT item, quantity FROM quantity_log ORDER BY rowid").fetchall()
    for item, quantity in log:
        db.execute("INSERT INTO item_history (item, quantity) VALUES (?, ?)", (item, quantity))
        db.commit()
~~~~

~~~~file scripts/start-time.sh
#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'kill "$pid" 2>/dev/null || true; rm -rf "$work"' EXIT
start=$(date +%s%N)
PANTRY_ADDR=127.0.0.1:0 PANTRY_DB="$work/pantry.db" python3 -m pantry.app >"$work/out" &
pid=$!
until grep -q '^serving on ' "$work/out" 2>/dev/null; do sleep 0.01; done
addr=$(sed -n 's/^serving on //p' "$work/out")
until curl -fsS "http://$addr/api/status" 2>/dev/null | grep -q '"seeded": true'; do sleep 0.01; done
echo $(( ($(date +%s%N) - start) / 1000000 ))
~~~~

~~~~patch
diff --git a/pantry/store.py b/pantry/store.py
index f5a7a62..d0ea562 100644
--- a/pantry/store.py
+++ b/pantry/store.py
@@ -1,5 +1,7 @@
 import sqlite3
 
+from pantry.history import rebuild, write_log
+
 SEED = [("rice", 2, "kg", 1), ("olive oil", 0.2, "l", 0.5)]
 FIELDS = ("name", "quantity", "unit", "minimum")
 
@@ -18,6 +20,8 @@ def seed(db):
     if db.execute("SELECT COUNT(*) FROM items").fetchone()[0] == 0:
         db.executemany("INSERT INTO items VALUES (?, ?, ?, ?)", SEED)
         db.commit()
+    write_log(db)
+    rebuild(db)
 
 
 def items(db):
~~~~
