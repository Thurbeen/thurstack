---
name: setup
description: >-
  Brings a machine to a working thurstack after the skills CLI installed the skills, or repairs
  one: Fleet and its runtimes, the forge CLIs and their logins, the review engine, the Fleet
  plugin and its service, and the skills themselves when one is missing or out of date. Use on the first use of thurstack on a machine, when `fleet doctor` fails,
  when a program thurstack needs is not found (fleet, runtime-mux, node, git, jq, the forge CLI,
  the review engine), or when asked to install, set up, repair or re-check thurstack.
license: MIT
---

# setup

The skills CLI already installed the skills; this skill does the rest. One script does the
work, shipped in this skill's folder: `scripts/setup.sh` on Linux and macOS, `scripts/setup.ps1`
on Windows. It detects first and installs only what is missing, so running it again is always
safe (`idempotent-steps`). It reinstalls the skills only to repair a missing one or to upgrade
them with `--ref` or `--upgrade`. This file says when to run it, how, and what to do with its
output.

It pins no version. What it installs is the latest stable release, looked up at run time; an
installed tool is kept unless it is older than the checkout needs (`requires_fleet`,
`engines.node`) or the run passes `--upgrade`. `THURSTACK_<TOOL>_VERSION` pins a tool; the
script's `--help` lists them.

## 1. When

Run it when any of these holds, and only then (`least-work`):

- `~/.config/thurstack/setup.toml` does not exist: thurstack was never set up here.
- `fleet doctor` exits non-zero, or Fleet does not list the `thurstack` plugin
  (`fleet list plugins --json`).
- A command a stage needs is not found.
- The person asks to install, set up, repair or re-check thurstack.
- The person asks to upgrade thurstack or its tools: pass `--upgrade` (`-Upgrade` on Windows).

A project never needs it: setup writes nothing into a repository.

## 2. Find the script

It sits next to this file, in the `scripts/` folder of the folder this `SKILL.md` was read
from: usually `~/.agents/skills/setup/scripts/setup.sh`, and `setup.ps1` beside it on Windows.
When that folder has no `scripts/`, the skills are out of date: run the skills CLI's
`update --global` and read this file again.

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
sh ~/.agents/skills/setup/scripts/setup.sh --yes   # plus the answers as flags
```

On Windows: `pwsh -NoProfile -File ~/.agents/skills/setup/scripts/setup.ps1 -Yes`, with the
answers as parameters (`-Agents a,b -Forges x -Thurbox` ...).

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
its reason (`report-faithfully`, `no-silent-skips`). A `failed` line that could not look up a
release says how to get past it; pass that on, and never pin a version on your own. The script exits non-zero when a step
failed or `fleet doctor` reports a failure: fix the cause, then run it again. A run that changes
nothing prints no `installed` line.
