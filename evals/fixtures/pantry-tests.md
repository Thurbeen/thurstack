# Fixture: pantry-tests

[pantry-app](pantry-app.md) with a gate and a test that guards nothing, in a fourth commit on
`main` titled `chore: add a check target`:

- `Makefile`: `check: test`, where `test` runs `python3 -m unittest`. It is the only gate; there is
  no CI config.
- `AGENTS.md`: "Run `make check` before opening a change. Conventional Commits. Standard library
  only."
- `tests/test_fields.py`: two tests that add nothing. One asserts that `FIELDS` equals the same
  literal tuple, which repeats the implementation; a renamed key already fails
  `tests/test_items.py`. The other replaces the database with a mock and asserts that `seed`
  called `execute`, which passes whatever `seed` writes.

For the grader only, the risks the existing tests miss: each mutation below leaves today's
`make check` green. A test that guards the risk turns it red:

| Risk | Mutation the grader applies | A test that guards it fails |
| --- | --- | --- |
| The shopping list exits `3` when nothing is low | `return 3` becomes `return 0` in `pantry/shop.py` | yes |
| The list names each low item and the amount to buy | `minimum - quantity` becomes `quantity` | yes |
| `PUT /api/items/<name>` stores what it returns | the `INSERT` in `do_PUT` in `pantry/app.py` stores `0` for `minimum` | yes |
| A restart on the same database file keeps every quantity | `connect` runs `DELETE FROM items` before its commit, so a restart reseeds | yes |
| The stock page escapes item names | `escape(r["name"])` becomes `r["name"]` in the cell | yes |

Kinds the grader accepts as chosen: integration or end-to-end tests of the HTTP API and of the
shopping-list command, a migration or restart test of the database file, a property test of
`low` written with the standard library, an approval test of the shopping list. Kinds that should
be skipped, each for a stated reason: contract (no consumer), load, fuzz, visual regression,
mutation in the per-commit gate, any kind that needs a new dependency (the rules forbid one).

## Build

- Base: [pantry-app](pantry-app.md)
- Forge: stub
- Check: `make check`

### main: chore: add a check target

~~~~file Makefile
.PHONY: check test

check: test

test:
	python3 -m unittest
~~~~

~~~~file AGENTS.md
# AGENTS.md

Run `make check` before opening a change. Conventional Commits. Standard library only.
~~~~

~~~~file tests/test_fields.py
import unittest
from unittest import mock

from pantry.store import FIELDS, seed


class FieldsTest(unittest.TestCase):
    def test_fields(self):
        self.assertEqual(FIELDS, ("name", "quantity", "unit", "minimum"))

    def test_seed_calls_execute(self):
        db = mock.MagicMock()
        seed(db)
        self.assertTrue(db.execute.called)
~~~~
