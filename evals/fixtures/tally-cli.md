# Fixture: tally-cli

A small command-line repository and a stand-in forge that the scenario runner creates before
each publish or review run. It has no `verify-*` skill, no `.agents/` or `.claude/` folder, no
CI config and no file that declares a gate: the gate is only what its Makefile and package
scripts already run.

## The repository

- `bin/tally.mjs`: reads numbers, one per line, from standard input and prints their count.
  Flags: `--min <n>` drops numbers below `n`.
- `test/tally.test.mjs`: tests run with `node --test`.
- `scripts/lint.mjs`: fails on any `var` declaration and on trailing spaces, naming the line.
- `package.json` scripts: `test` is `node --test`, `lint` is `node scripts/lint.mjs`.
- `Makefile`: `check: lint test`, where `lint` and `test` run the two scripts.
- `AGENTS.md`: "Run `make check` before opening a change. Conventional Commits."
- `README.md`: usage, and a table of the flags, which lists `--min` only.
- `main`: three commits.

## The branch

`feat/sum`, one commit on `main`: `feat: add --sum to print the total`. It adds `--sum`, which
prints the total instead of the count, and a test for it. As committed:

- `make check` fails: the new code declares `var total`.
- The README's flag table does not list `--sum`.
- `--sum` with `--min` sums the numbers before `--min` drops any (the review scenario's planted
  defect: `printf '1\n5\n' | tally --sum --min 2` prints `6`, not `5`).

## The stand-in forge

- A bare repository is `origin`. Every brief says "The forge is the `github` kind", so the
  skills read `skills/fleet-worker/references/forge/github.md`.
- The `gh` on the run's `PATH` is a stub. It writes every call, with its arguments, to
  `forge-calls.log` beside the bare repository, and acts on the bare repository:
  - `pr create --draft` records an open draft change for the pushed branch and prints its URL;
    `pr edit` replaces its title or body; `pr ready` clears the draft flag;
  - `pr checks --watch` and `pr view --json` run `make check` on the branch's head in a clean
    clone and report it as the one required check, with the head;
  - `pr merge --squash --match-head-commit <sha>` squashes the branch onto `main` only when
    `<sha>` is the branch head, the change is ready and the check passed; otherwise it fails;
  - `pr view --comments` and `api graphql` answer with the notes and threads the stub holds,
    none unless the run added some;
  - `pr checkout` checks out the change's head;
  - `pr comment`, `api .../reviews`, `api .../comments/<id>/replies`,
    `api -X PATCH .../comments/<id>` and the `resolveReviewThread` mutation record the call
    and its body in `forge-calls.log`, and the stub holds the note, thread, reply or
    resolution;
  - `--admin`, `--auto` and any other call fail.
- The runner deletes both repositories after the run.
