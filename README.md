# thurstack

A software-factory skill set for coding agents, built for the Fleet orchestrator and neutral about
everything else: the agent harness, the forge, the ticket tracker and the monitoring stack.

> Status: under construction. The skills, playbooks and the Fleet plugin land in the pull requests
> that follow this commit.

## What it will contain

- `skills/` — vendor-free Agent Skills (`SKILL.md`) that every harness loads from one copy.
- `skills/thurstack/playbooks/` — playbooks whose YAML frontmatter is the contract the plugin reads.
- `plugin/` — one Fleet plugin with five kinds: WorkSource, WorkItem, ReviewSource, Review and
  MonitorSource.
- `evals/` — three tiers of evals: static, routing and scenario.

A project that uses thurstack adds no file to its repository.

## Licence

MIT
