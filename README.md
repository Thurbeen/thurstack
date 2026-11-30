# thurstack

A software-factory skill set for coding agents, built for the Fleet orchestrator and neutral
about the agent harness, the forge, the tracker and the monitoring stack.

## Start

```sh
curl -fsSL https://raw.githubusercontent.com/Thurbeen/thurstack/main/scripts/setup.sh | sh
```

On Windows: `irm https://raw.githubusercontent.com/Thurbeen/thurstack/main/scripts/setup.ps1 | iex`.

Then give your coding agent the work, or open a brief with `Use the thurstack skill.` The
[router](skills/thurstack/SKILL.md) picks one playbook and runs it:

- **deliver**: investigate, design, feature (refactor, upgrade), bugfix, review, eval
- **operate**: release, health-sweep, alert, incident

## Docs

- [Install and setup](docs/install.md)
- [Skills](docs/skills.md)
- [Playbooks](docs/playbooks.md)
- [Running in a Fleet Task](docs/fleet-tasks.md)
- [Publish and review](docs/publish-and-review.md)
- [The Fleet plugin](docs/plugin.md)
- [Principles](skills/principles/SKILL.md)
- [Evals and checks](docs/evals.md)
- [Contributing](AGENTS.md)

MIT licence.
