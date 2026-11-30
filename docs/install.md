# Install and setup

Two steps. The skills CLI installs the skills; the setup skill does everything else.

```sh
npx skills@1.9.1 add Thurbeen/thurstack --global --skill '*' \
  --agent universal claude-code --yes
```

`--agent universal` installs one copy in `~/.agents/skills`, the folder Codex, Cursor, Gemini CLI,
OpenCode, Copilot and the other universal agents read; `claude-code` adds one symlink per skill in
`~/.claude/skills`. Keep `--global`: without it the CLI installs into the current project, which
adds files to that repository. A re-run changes nothing. The version is the one this repository
pins.

```text
~/.agents/skills/<skill>/        the one copy: Codex, Cursor, Gemini CLI, OpenCode, Copilot
~/.claude/skills/<skill>  ──►    symlink to the copy above: Claude Code
```

Then tell your agent `Set up thurstack.` The router sends it to the
[setup skill](../skills/setup/SKILL.md), which asks your choices in one message and runs its
own script, `scripts/setup.sh` (`scripts/setup.ps1` on Windows) inside the installed skill.
That script is not an entry point of its own: the skill decides when to run it, with which
flags, and reads its output.

Update with `npx skills@1.9.1 update --global`, then ask for setup again.

## What setup does

```text
answers ─► system packages ─► tools ─────────────► thurstack ─────────► Fleet ───────────► check
setup.toml  git, tmux, curl   jq, node, forge CLIs  checkout at a        config: plugin,   fleet
or one      (root: asks)      Fleet + runtimes,     release; skills      forge hosts,      doctor
question                      herdr-core, thurview  repaired if missing  herdr runtime
                                                                         (diff: asks),
                                                                         EnvProvider,
                                                                         logins, service,
                                                                         VEGA
```

| Step | Detects | Installs, when missing |
| --- | --- | --- |
| System packages | `git`, `tmux`, `curl` on PATH | the package manager's packages (Homebrew, apt, dnf, pacman, apk, zypper) |
| jq | `jq` | the jq release binary, checksum verified |
| Node | `node` 22.20 or later | the Node.js release, checksum verified, linked into `~/.local/bin` |
| Forge CLIs | `gh`, `glab`, for the chosen forges | the release archive, checksum verified |
| Fleet | `fleet` 3.x and `runtime-mux` (and `thurbox` when chosen) | Fleet's own installer, `--fleet-only` unless thurbox is chosen; it also ships `runtime-herdr` and `workspace-git` |
| herdr-core | `hc`, when herdr is chosen | herdr-core's own installer |
| thurview | `thurview` | the npm package, into `~/.local` |
| thurstack | the checkout in `~/.local/share/thurstack/checkout`, which the Fleet plugin runs from | a clone at the latest release, or at `--ref` |
| Skills | each skill in `~/.agents/skills` (and `~/.claude/skills` when that agent is chosen) | only a repair or an upgrade: the pinned [`skills` CLI](https://github.com/vercel-labs/skills), `--global`, from the checkout, when a skill is missing or `--ref` moved the checkout |
| Fleet config | `config.toml` | `fleet init` when there is none |
| Config entries | `[plugins.thurstack]`, `[forge.hosts."<host>"]`, `[runtimes.herdr]` | appended, after showing the diff |
| EnvProvider | `thurstack-adapters` | an empty one, which the plugin's adapters read their tokens from |
| Logins | `<forge CLI> auth status` | the CLI's own login, in a terminal only |
| Service | `fleet service status` | `fleet service install --now`, when chosen and the machine has a user service manager |
| VEGA | the Task `vega` | VEGA's own installer, from a pinned commit, when chosen |

It ends with `fleet doctor`, and exits non-zero when a step failed or the doctor reports a
failure. Each line of output starts with `ok`, `installed`, `note` or `failed`.

The versions are pinned at the top of each script, each read from its release page or registry.
The plugin registration is the one in [the plugin docs](plugin/README.md#registration), with `program`
set to the `node` on PATH.

## Choices

The script has six choices. The setup skill asks them in one message, with the recommended
answers, and passes them as flags; run in a terminal, the script asks the same one prompt
itself. They are recorded in `~/.config/thurstack/setup.toml`, per machine. A re-run reads that
file and asks nothing; a flag overrides an answer and updates the file. `--yes`, or a run with
no terminal, takes the recommended answers.

| Choice | Flag | Recommended |
| --- | --- | --- |
| `agents` | `--agents claude-code,codex` | the coding agents found on PATH, else every one the skills CLI knows |
| `forges` | `--forges github,gitlab` or `none` | the forges whose CLI is on PATH, else `github` |
| `thurbox` | `--thurbox`, `--no-thurbox` | yes when thurbox is already installed |
| `herdr` | `--herdr`, `--no-herdr` | yes when herdr-core is already installed |
| `service` | `--service`, `--no-service` | yes when the machine has a systemd user session, or on macOS |
| `vega` | `--vega`, `--no-vega` | yes when VEGA is already checked out |

| Agent | `--agents` | Reads skills from |
| --- | --- | --- |
| Claude Code | `claude-code` | `~/.claude/skills` (a link to the one copy) |
| Codex | `codex` | `~/.agents/skills` |
| Cursor | `cursor` | `~/.agents/skills` |
| Gemini CLI | `gemini-cli` | `~/.agents/skills` |
| OpenCode | `opencode` | `~/.agents/skills` |
| Copilot | `github-copilot` | `~/.agents/skills` |

## What it never does alone

- **Root.** System packages need root on Linux. Without `--sudo`, the script prints the exact
  `sudo` command, asks in a terminal, and otherwise stops that step. It never calls `sudo`
  unasked.
- **An existing Fleet config.** It prints the diff and asks in a terminal; otherwise it leaves
  the file as it was. `--edit-config` allows the change. A config that `fleet init` wrote in the
  same run is not an existing one.
- **A project.** It writes nothing into a repository.

VEGA's installer adds `[forge.hosts]` itself when the config has none and a forge CLI is on
PATH; with at least one forge chosen, setup has already added them.

## Windows

`setup.ps1` needs PowerShell 7. It does the same with winget for Git, jq, Node.js and the forge
CLIs (winget installs the version its catalogue holds), Fleet's `install.ps1`, and the psmux
release, checksum pinned, that `runtime-mux` drives on Windows. Choices are parameters (`-Yes`,
`-Agents`, `-Forges`, `-Thurbox`, `-Service`, `-Vega`, `-Ref`, `-EditConfig`; `-Service:$false`
turns one off). The answers file is `%APPDATA%\thurstack\setup.toml` and the checkout
`%LOCALAPPDATA%\thurstack\checkout`. herdr-core and `runtime-herdr` do not run on Windows, so
the herdr choice is not offered there. On Windows the config change is shown as the lines it
appends, and the service is recommended, since Task Scheduler is always there.

## Tests

- `scripts/test/setup.bats` runs `skills/setup/scripts/setup.sh` with every external program
  stubbed on PATH: a fresh machine, a re-run that changes and asks nothing, a partly installed
  machine, skills the CLI already installed (kept) and a new `--ref` (upgraded), sudo and config
  consent, the one prompt, recorded answers and flags, the service, logins and the doctor.
- CI runs the real script in a fresh Ubuntu container (`--yes`, then a re-run), in a second
  container with git, curl, jq and tmux already installed, and on a macOS runner. Those runs
  install everything for real: system packages, jq, Node, the GitHub CLI, Fleet, thurview, the
  checkout at the change's commit, the skills, the config and the EnvProvider, and check that
  Fleet lists the plugin as available. They do not cover forge logins (no person), the user
  service (no systemd in a container), herdr, thurbox, the GitLab CLI or VEGA, which stay
  covered by the stubbed tests only.
- `evals/static/test/install.test.ts` installs the skills with the pinned skills CLI into an
  empty home and checks the one copy, the Claude Code links and that both setup scripts arrive
  inside the setup skill, `setup.sh` executable. It also checks that the README and this page
  document that command and no piped download.
- CI runs `setup.ps1` on a Windows runner, then again, and checks that the re-run installs,
  asks and changes nothing. The runner image already has Git, jq, Node.js and the GitHub CLI, so
  that run installs Fleet, psmux, thurview, the checkout, the skills and the config for real;
  the winget paths are not exercised.
