---
name: setup
description: >-
  Brings a machine to a working thurstack, or repairs one: Fleet and its runtimes, the forge
  CLIs and their logins, the review engine, the skills for each coding agent, the Fleet plugin
  and its service. Use on the first use of thurstack on a machine, when `fleet doctor` fails,
  when a program thurstack needs is not found (fleet, runtime-mux, node, git, jq, the forge CLI,
  the review engine), or when asked to install, set up, repair or re-check thurstack.
license: MIT
---

# setup

One script does the work: `scripts/setup.sh` on Linux and macOS, `scripts/setup.ps1` on
Windows. It detects first and installs only what is missing, so running it again is always
safe (`idempotent-steps`). This file says when to run it, how, and what to do with its output.

## 1. When

Run it when any of these holds, and only then (`least-work`):

- `~/.config/thurstack/setup.toml` does not exist: thurstack was never set up here.
- `fleet doctor` exits non-zero, or Fleet does not list the `thurstack` plugin
  (`fleet list plugins --json`).
- A command a stage needs is not found.
- The person asks to install, set up, repair or re-check thurstack.

A project never needs it: setup writes nothing into a repository.

## 2. Find the script

1. The checkout setup made last time: `~/.local/share/thurstack/checkout/scripts/setup.sh`, or
   `%LOCALAPPDATA%\thurstack\checkout\scripts\setup.ps1` on Windows.
2. Otherwise the thurstack repository itself, at the URL the person installed the skills
   from. The README's first command fetches the script from it.

## 3. Settle the choices in one question

The script has six choices: `agents`, `forges`, `thurbox`, `herdr`, `service`, `vega`. It
records them per machine in `~/.config/thurstack/setup.toml` and never asks again.

- When that file holds all six, run the script with no choice flags.
- Otherwise run `setup.sh --help` to see the choices, then ask the person all of them in one
  message, each with the answer the script recommends. Pass the answers as flags
  (`--agents a,b --forges x --herdr` ...). If the person is not reachable and the brief does not
  say, run with `--yes`, which takes the recommended answers, and record it as a ruling
  (`rulings-not-stalls`).
- In a terminal the person uses, they can instead run the script themselves: it asks the same
  question once.

## 4. Run it

```sh
sh ~/.local/share/thurstack/checkout/scripts/setup.sh --yes   # plus the answers as flags
```

- Never pass `--sudo` or `--edit-config` on your own. Run without them first. When the script
  needs root for a system package, it prints the exact command and stops that step; when it
  would change an existing Fleet config, it prints the diff and leaves the file alone. Show the
  person that command or diff, and run again with the flag only after they say yes
  (`ask-when-its-theirs`, `smallest-blast-radius`).
- A forge login needs the person at a terminal. Pass on the login command the script names;
  never try to log in for them.

## 5. Read the result

Each line starts with `ok`, `installed`, `note` or `failed`; `fleet doctor`'s report follows.
Report what was installed, every `note` the person must act on, and every `failed` line with
its reason (`report-faithfully`, `no-silent-skips`). The script exits non-zero when a step
failed or `fleet doctor` reports a failure: fix the cause, then run it again. A run that changes
nothing prints no `installed` line.
