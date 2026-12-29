<p align="center"><picture><source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="brand/logo-dark.svg"><source media="(prefers-reduced-motion: reduce)" srcset="brand/logo-light.svg"><source media="(prefers-color-scheme: dark)" srcset="brand/logo-animated-dark.svg"><img src="brand/logo-animated-light.svg" alt="thurstack" height="64"></picture></p>

# thurstack

thurstack turns a coding agent into a software factory: it takes work from a ticket, an alert or
a request through refine, build, review, merge and release, asking a person only when a step is
hard to undo. The skills are plain markdown any agent harness loads; one Fleet plugin runs them
as Fleet Tasks, with no vendor named outside its adapters.

![How thurstack's parts talk](docs/architecture.svg)

## Start

```sh
npx skills add Thurbeen/thurstack --global --skill '*' \
  --agent universal claude-code --yes
```

`universal` puts one copy in `~/.agents/skills`, which most agents read; `claude-code` links it into
`~/.claude/skills`. Keep `--global`. Then tell your agent `Set up thurstack.` The
[setup skill](skills/setup/SKILL.md) installs Fleet and the rest, asking your choices once.

From there, give your coding agent the work, or open a brief with `Use the thurstack skill.` The
[router](skills/thurstack/SKILL.md) picks one playbook and runs it:

- **deliver**: investigate, design, feature (refactor, upgrade), bugfix, review, eval
- **operate**: release, health-sweep, alert, incident

## Docs

Start at [docs/README.md](docs/README.md). Contributing: [AGENTS.md](AGENTS.md).

MIT licence.
