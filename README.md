# thurstack

A software-factory skill set for coding agents, built for the Fleet orchestrator and neutral
about the agent harness, the forge, the tracker and the monitoring stack.

## Start

```sh
npx skills@1.9.1 add Thurbeen/thurstack --global --skill '*' \
  --agent claude-code codex cursor gemini-cli opencode github-copilot --yes
```

Keep `--global`, and only the agents you use. Then tell your agent `Set up thurstack.` The
[setup skill](skills/setup/SKILL.md) installs Fleet and the rest, asking your choices once.

From there, give your coding agent the work, or open a brief with `Use the thurstack skill.` The
[router](skills/thurstack/SKILL.md) picks one playbook and runs it:

- **deliver**: investigate, design, feature (refactor, upgrade), bugfix, review, eval
- **operate**: release, health-sweep, alert, incident

## Docs

- [Architecture](docs/architecture.md): the parts, how they talk, the decisions
- [Install and setup](docs/install.md)
- [Skills](docs/skills.md), [principles](skills/principles/SKILL.md)
- [Playbooks](docs/playbooks.md)
- [thurstack in Fleet](docs/fleet.md)
- [The Fleet plugin](docs/plugin/README.md)
- [Evals and checks](docs/evals.md)
- [Contributing](AGENTS.md)

MIT licence.
