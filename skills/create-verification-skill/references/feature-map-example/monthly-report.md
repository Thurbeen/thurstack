# Monthly report

A user asks for a month's report and gets the total per category and a CSV file of every
expense in that month, written to the folder they name.

## Sub-features

- `report-totals` returns the total per category for a month.
- `report-csv` writes the month's expenses to a CSV file.
- `report-empty` reports a month with no expenses as zero totals, not an error.

## How to get to it (user POV)

- Send `GET /reports/<yyyy-mm>`.
- Run `ledger report <yyyy-mm> [--csv <folder>]`.

## Driving it with verify-ledger

Preconditions:

- Ledger is at the baseline and `scripts/doctor` reports `ready`.
- The expenses from [Add an expense](add-expense.md) exist, or the baseline alone: the
  recipe below assumes the baseline alone.

- **Totals.** Run `scripts/api GET /reports/2026-11`. Status `200`; `travel` is `"42.50"` and
  `food` is `"0.00"`.
- **CSV export.** Run
  `scripts/cli -- ledger report 2026-11 --csv "$RUN_DIR/evidence/report-2026-11"`. Exit code
  `0`; stdout names `ledger-2026-11.csv`.
- **Read the file.** Run `cat "$RUN_DIR/evidence/report-2026-11/ledger-2026-11.csv"`. A header
  `date,category,amount,note` and one row `2026-11-03,travel,42.50,Train to Lyon`.
- **Empty month.** Run `scripts/api GET /reports/2026-01`. Status `200`; every total is
  `"0.00"`.
- **Proof.** The CSV file itself and the two report responses under `$RUN_DIR/evidence/`.

## Gotchas

- The CSV folder must exist; the CLI refuses to create it and exits `1`.
- The report is computed in the server's time zone. A seed expense near midnight can land in
  the next month.
- The export goes under `$RUN_DIR`, never into the checkout: a report written in the
  repository would be picked up by `git status`.
