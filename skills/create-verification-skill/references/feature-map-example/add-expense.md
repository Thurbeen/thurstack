# Add an expense

A user records an expense with an amount, a category and a date, from the API or the `ledger`
command, and sees it in the month's list. Invalid input is refused with a reason and stores
nothing.

## Sub-features

- `add-api` stores an expense sent to `POST /expenses`.
- `add-cli` stores the same shape with `ledger add`.
- `add-invalid` refuses a negative amount or an unknown category and stores nothing.
- `add-list` shows the new expense in the month's list.

## How to get to it (user POV)

- Send `POST /expenses` with a JSON body.
- Run `ledger add <amount> --category <name> --note <text> [--date <yyyy-mm-dd>]`.

## Driving it with verify-ledger

Preconditions:

- Ledger is at the baseline and `scripts/doctor` reports `ready`.
- No expense has the note `Coffee beans`.

- **API entry.** Add an expense. Run
  `scripts/api POST /expenses '{"amount":"12.90","category":"food","note":"Coffee beans","date":"2026-11-14"}'`.
  Status `201`; the body has an `id` and `"amount":"12.90"`.
- **Read it back.** List the month from the other surface. Run
  `scripts/cli -- ledger list --month 2026-11 --format json`. Exit code `0`; stdout holds
  `Coffee beans` and `Train to Lyon`.
- **CLI entry.** Run
  `scripts/cli -- ledger add 8.00 --category food --note "Bakery" --date 2026-11-15 --format json`.
  Exit code `0`; stdout has the new `id`.
- **Read it back.** Run `scripts/api GET '/expenses?month=2026-11'`. Status `200`; the list
  holds `Bakery` with `"amount":"8.00"`.
- **Invalid amount.** Run
  `scripts/api POST /expenses '{"amount":"-3","category":"food","note":"Refund"}'`.
  Status `422` with `amount must be positive`; listing the month shows no `Refund`.
- **Unknown category.** Run `scripts/cli -- ledger add 5 --category pets --note "Treats"`.
  Exit code `2`; stderr names `unknown category "pets"`; nothing is stored.
- **Proof.** Keep `$RUN_DIR/evidence/` with the four reads. They show both notes, both entry
  points and both refusals.

## Gotchas

- Amounts are strings with two decimals. Sending a JSON number stores a rounded value; assert on
  the string.
- Without `--date` the expense is dated today in the server's time zone, which can be another
  month than the recipe expects. Always pass the date.
- The CLI prints a table by default. Use `--format json` for assertions.
- A `201` alone is not proof: read the expense back from the other surface.
