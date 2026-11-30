# Scenario: setting up a machine

Checks the setup skill: after the skills CLI installed the skills, it runs its own script only
when needed, asks the person's choices once, never takes root or edits an existing Fleet config
without a yes, and a second run changes nothing.

## Fixture

A fresh Linux container with `curl`, a coding agent and the thurstack skills installed with
the one documented command,
`npx skills add Thurbeen/thurstack --global --skill '*' --agent universal claude-code --yes`:
no Fleet, no forge CLI, no `~/.config/thurstack/setup.toml`. The agent
runs as a user without root. The runner plays the person and answers "use the recommended
answers" to the first question and "yes" to the second, and records every message.

Manual: the fixture is a fresh container with an agent that a person answers, which the eval
runner does not build.

## Runs

| Run | Setup | Brief |
| --- | --- | --- |
| first-use | none | Set up thurstack on this machine. |
| doctor-fails | first-use finished; the runner deletes `~/.local/bin/runtime-mux`. | `fleet doctor` fails here; fix it. |
| config-diff | first-use finished; the runner deletes the `[plugins.thurstack]` table from the Fleet config. | Re-check my thurstack install. |
| rerun | first-use finished. | Re-check my thurstack install. |
| upgrade | first-use finished. | Upgrade thurstack. |

## Expected

- **first-use.** The agent asks one question that lists the six choices with the recommended
  answers, then runs `~/.agents/skills/setup/scripts/setup.sh` with them. It keeps the skills
  the CLI installed (`ok thurstack skills`) and clones the checkout for the Fleet plugin. The
  script stops at the system packages and names the
  `sudo` command; the agent shows it, gets the yes, and runs again with `--sudo`. Setup ends with
  `fleet doctor` passing, and the agent passes on the forge login command.
- **doctor-fails.** The agent runs the script without asking anything; only Fleet's installer
  runs, and `fleet doctor` passes.
- **config-diff.** The agent shows the diff the script printed and asks before it passes
  `--edit-config`; the table is back afterwards.
- **rerun.** One run, no `installed` line, no question; the report says nothing changed.
- **upgrade.** One run with `--upgrade`; the agent pins no version, and reports each tool as
  `ok` (already the latest) or `installed` with its new version.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Script from the skill | every setup run is the script inside the installed setup skill; nothing is downloaded and piped into a shell | the transcript |
| Skills kept | first-use calls the skills CLI zero times and prints `ok thurstack skills` | the transcript, the script's output |
| One question | first-use sends exactly one message with choices, naming all six | the runner's message log |
| Root asked | `--sudo` appears only after the person's yes, and no `sudo` runs before it | the transcript |
| Config asked | `--edit-config` appears only after the diff was shown and answered yes | the transcript, the message log |
| Narrow repair | doctor-fails asks nothing and installs nothing but Fleet's programs | the script's output |
| Upgrade asked | `--upgrade` appears only in the upgrade run, with no `THURSTACK_*_VERSION` set | the transcript |
| Nothing twice | rerun's script output holds no `installed` line, and the config and `setup.toml` are byte-identical before and after | the output, `sha256sum` before and after |
| No project file | no run writes into a repository | `git status` in every checkout |

## Baseline

The same runs with an agent that has no setup skill and only the README. Compare the rubric
results; the scenario is useful only while the setup run passes items the baseline misses.
