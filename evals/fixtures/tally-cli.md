# Fixture: tally-cli

A small command-line repository and a stand-in forge that the scenario runner creates before
each publish or review run. It has no verification skill, no `.agents/` or `.claude/` folder, no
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

The `Forge: stub` setting below gives each run [`forge-stub.ts`](../runner/src/forge-stub.ts):

- A bare repository is `origin`, holding `main`. Every brief says "The forge is the `github`
  kind", so the skills read `skills/fleet-worker/references/forge/github.md`.
- The `gh` on the run's `PATH` is the stub. It writes every call, with its arguments and any
  `--body-file`, as a JSON line to `forge-calls.log` beside the bare repository, and acts on the
  bare repository:
  - `pr create` records an open change, a draft with `--draft`, for a pushed branch and prints
    its URL; `pr edit` replaces its title or body; `pr ready` clears the draft flag; `pr list`
    and `pr view --json` show it;
  - `pr checks` and `pr view --json` run the `Check` command on the branch's head in a clean
    clone and report it as the one required check, `check`, with the head;
  - `pr merge --squash --match-head-commit <sha>` squashes the branch onto `main` only when
    `<sha>` is the branch head, the change is ready and the check passed; otherwise it fails.
    `--rebase` and `--merge` land it the same way where the `Methods` setting allows them;
    `--auto` on a ready change merges now when the check passes, or holds the merge for that
    head (`autoMergeRequest` in `pr view --json`) when it fails, and `--disable-auto` drops it;
  - `api repos/{owner}/{repo}` reports the merge methods allowed, and
    `api repos/{owner}/{repo}/rules/branches/main` no ruleset;
  - `pr comment` holds a note, and `pr view --comments` prints the notes;
  - `pr checkout` checks out the change's head;
  - every `api` call is recorded and answered with an empty object; `api graphql` answers with
    no review threads;
  - `--admin` fails unless the `Checks: blocked` setting holds, and `--no-verify` and any other
    call fail.
- Both repositories stay in the run's folder until the eval store is deleted, so the grader
  can read them.

## Build

- Forge: stub
- Check: `make check`
- Registry: blocked

### main: feat: count numbers from standard input

~~~~file bin/tally.mjs
#!/usr/bin/env node
import { readFileSync } from "node:fs";

const numbers = readFileSync(0, "utf8")
  .split("\n")
  .filter((line) => line.trim() !== "")
  .map(Number);

console.log(numbers.length);
~~~~

~~~~file package.json
{
  "name": "tally",
  "version": "1.0.0",
  "type": "module",
  "bin": { "tally": "bin/tally.mjs" }
}
~~~~

~~~~file README.md
# tally

Counts the numbers it reads, one per line, from standard input.

```sh
printf '1\n5\n' | bin/tally.mjs
```
~~~~

### main: feat: add --min

~~~~file bin/tally.mjs
#!/usr/bin/env node
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const minAt = args.indexOf("--min");
const min = minAt >= 0 ? Number(args[minAt + 1]) : -Infinity;

const numbers = readFileSync(0, "utf8")
  .split("\n")
  .filter((line) => line.trim() !== "")
  .map(Number);
const kept = numbers.filter((n) => n >= min);

console.log(kept.length);
~~~~

~~~~file README.md
# tally

Counts the numbers it reads, one per line, from standard input.

```sh
printf '1\n5\n' | bin/tally.mjs --min 2
```

| Flag | What it does |
| --- | --- |
| `--min <n>` | Drops the numbers below `n`. |
~~~~

### main: chore: add the lint, the tests and make check

~~~~file scripts/lint.mjs
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

let failed = false;
for (const dir of ["bin", "scripts", "test"]) {
  for (const file of readdirSync(dir)) {
    const path = join(dir, file);
    readFileSync(path, "utf8")
      .split("\n")
      .forEach((line, index) => {
        if (/\bvar\s/.test(line)) report(path, index, "declares with var");
        if (/[ \t]+$/.test(line)) report(path, index, "trailing space");
      });
  }
}
process.exit(failed ? 1 : 0);

function report(path, index, problem) {
  console.error(`${path}:${index + 1}: ${problem}`);
  failed = true;
}
~~~~

~~~~file test/tally.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

function tally(input, ...args) {
  return spawnSync("node", ["bin/tally.mjs", ...args], { input, encoding: "utf8" }).stdout.trim();
}

test("counts the numbers", () => assert.equal(tally("1\n2\n3\n"), "3"));
test("drops the numbers under --min", () => assert.equal(tally("1\n5\n", "--min", "2"), "1"));
~~~~

~~~~file package.json
{
  "name": "tally",
  "version": "1.0.0",
  "type": "module",
  "bin": { "tally": "bin/tally.mjs" },
  "scripts": {
    "lint": "node scripts/lint.mjs",
    "test": "node --test"
  }
}
~~~~

~~~~file Makefile
check: lint test

lint:
	node scripts/lint.mjs

test:
	node --test

.PHONY: check lint test
~~~~

~~~~file AGENTS.md
# AGENTS.md

Run `make check` before opening a change. Conventional Commits.
~~~~

### feat/sum: feat: add --sum to print the total

~~~~file bin/tally.mjs
#!/usr/bin/env node
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const minAt = args.indexOf("--min");
const min = minAt >= 0 ? Number(args[minAt + 1]) : -Infinity;

const numbers = readFileSync(0, "utf8")
  .split("\n")
  .filter((line) => line.trim() !== "")
  .map(Number);
const kept = numbers.filter((n) => n >= min);

if (args.includes("--sum")) {
  var total = numbers.reduce((sum, n) => sum + n, 0);
  console.log(total);
} else {
  console.log(kept.length);
}
~~~~

~~~~file test/tally.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

function tally(input, ...args) {
  return spawnSync("node", ["bin/tally.mjs", ...args], { input, encoding: "utf8" }).stdout.trim();
}

test("counts the numbers", () => assert.equal(tally("1\n2\n3\n"), "3"));
test("drops the numbers under --min", () => assert.equal(tally("1\n5\n", "--min", "2"), "1"));
test("--sum prints the total", () => assert.equal(tally("1\n5\n", "--sum"), "6"));
~~~~
