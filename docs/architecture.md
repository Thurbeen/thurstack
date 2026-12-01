# Architecture

thurstack is two things: markdown skills that a coding agent runs in its harness, and one Fleet
plugin that turns tickets, alerts and open changes into Fleet Tasks that run those skills.

![The parts and how they talk](architecture.svg)

| Part | Where | What it does | Doc |
| --- | --- | --- | --- |
| Skills | `skills/` | The router, the stage skills, fleet-worker, principles, setup, unslop. | [skills](skills.md) |
| Playbooks | `skills/thurstack/playbooks/` | Which stages a kind of work goes through, and where it stops for a person. | [playbooks](playbooks.md) |
| Fleet contract | `skills/fleet-worker/`, `templates/` | How a stage talks to Fleet: brief, declarations, Questions, inbox, result. | [fleet](fleet.md) |
| Plugin | `plugin/` | Five resource kinds that create and chain the Tasks, with ports and adapters. | [plugin](plugin/README.md) |
| Evals | `evals/` | Static checks on every commit, routing cases, scenarios. | [evals](evals.md) |
| Install | `skills/setup/` | The skills CLI, then the setup skill. | [install](install.md) |

## Ports

Skills and the plugin name a port ("the forge", "the tracker"), never a vendor. The ports are
forge, tracker, review engine, people, paging, telemetry, platform and secrets; the static
checker holds the vendor names of each in
[`evals/static/vocabulary.json`](../evals/static/vocabulary.json) and refuses them outside the
places where vendors live:

- `skills/*/references/forge/`, `references/harness/` and `references/engines/`: the commands
  for one forge, harness or review engine, read only when that one is in use;
- `plugin/src/adapters/`: the code behind the plugin's ports
  ([ports and adapters](plugin/README.md#ports-and-adapters));
- `skills/setup/scripts/`: the installer the setup skill ships, which has to name what it
  installs.

## Decisions

- **A project adds no file.** No settings file, no review config. Settings are detected from the
  repository (the gate from its CI, Makefile, justfile, package scripts or build tool; the rules
  from its agent and contributing guides), then taken from the Fleet resource that started the
  work, then from the brief; each overrides the one before
  ([settings](../skills/thurstack/references/settings.md)). Turned down: a `.thurstack.yaml` in
  each repository, which every project would have to keep up to date.
- **One playbook file for the agent and the plugin.** The frontmatter is the contract the
  plugin reads to create and chain Tasks; the body is what the agent reads to run a stage. They
  cannot drift apart. Turned down: a pipeline defined in the plugin and a second copy in the
  skills.
- **Fleet is the supported mode.** Outside Fleet, the router triggers from its own
  description, runs the next stages in the same session and asks the person directly at gates.
- **Proceed by default.** A routine choice becomes a Ruling; work stops for a person only at a
  gate whose approval class applies ([gates](playbooks.md#when-the-work-stops-for-a-person)).
- **Review is inline by default.** A fresh subagent reviews the local branch before the change
  leaves draft. Posting a review and a dedicated review Task are opt-in.
- **The worker never sleeps or polls.** It ends its turn and waits in the inbox; the plugin
  schedules waits, release check rounds and chained playbooks.
- **The plugin holds no state.** Everything it knows is in the status of its objects;
  `probes` and `reconcile` are pure, `observe` and `perform` are the only I/O.
- **Project know-how stays in the project.** thurstack defines each stage's contract; review
  dimensions, signals, severity, test kinds, doc style and runbooks come from the project's own
  skills and agents, and a stage without them does a generic minimum and declares a Finding
  suggesting one. Turned down: shared triage, diagnose, postmortem, test-strategy, docs and
  verification-skill skills, which guessed project content and were wrong for most projects.
- **Learning stays in git.** feature and bugfix end with a `Solution:` note in the change
  description and the final commit message; refine and a diagnosis search `git log` for them.
  Turned down: a lessons file in the repository.
