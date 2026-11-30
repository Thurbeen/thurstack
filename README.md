# thurstack

A software-factory skill set for coding agents, built for the Fleet orchestrator and neutral about
everything else: the agent harness, the forge, the ticket tracker and the monitoring stack.

> Status: under construction. publish, review, fleet-worker, the evals beyond the static tier
> and the Fleet plugin land in the pull requests that follow.

A project that uses thurstack adds no file to its repository.

## Install

One command installs every skill for every supported harness, from a single copy:

```sh
npx skills add Thurbeen/thurstack --global --skill '*' \
  --agent claude-code codex cursor gemini-cli opencode github-copilot --yes
```

It uses the [`skills` CLI](https://github.com/vercel-labs/skills). Keep `--global`: without it the
CLI installs into the current project, which would add files to that repository.

```text
~/.agents/skills/<skill>/        the one copy: Codex, Cursor, Gemini CLI, OpenCode, Copilot
~/.claude/skills/<skill>  ──►    symlink to the copy above: Claude Code
```

| Harness     | `--agent`        | Reads skills from                      |
| ----------- | ---------------- | -------------------------------------- |
| Claude Code | `claude-code`    | `~/.claude/skills` (symlink)           |
| Codex       | `codex`          | `~/.agents/skills`                     |
| Cursor      | `cursor`         | `~/.agents/skills`                     |
| Gemini CLI  | `gemini-cli`     | `~/.agents/skills`                     |
| OpenCode    | `opencode`       | `~/.agents/skills`                     |
| Copilot     | `github-copilot` | `~/.agents/skills`                     |

Without `--agent`, the CLI links the harnesses it detects, or every harness it knows when it
detects none; it still writes one copy. To pin a release, add the tag:
`npx skills add Thurbeen/thurstack@v1.2.3 …`. Update with `npx skills update --global`.

## Skills layout

Every skill follows the [Agent Skills](https://agentskills.io/specification) format:

```text
skills/<name>/
  SKILL.md           frontmatter (name, description, optional license, compatibility,
                     metadata, allowed-tools) and the instructions
  references/        optional: files SKILL.md links to, read only when needed
```

| Skill | What it does |
| --- | --- |
| [thurstack](skills/thurstack/SKILL.md) | The router: picks a playbook, resolves the settings, runs the stages. |
| [refine](skills/refine/SKILL.md) | Request to decisions, acceptance criteria and a plan; rulings over questions. |
| [build](skills/build/SKILL.md) | Failing end-to-end test first, fan-out, proof with evidence, `Solution:` notes. |
| [monitor](skills/monitor/SKILL.md) | Live signals for a scope or a release to a healthy, degraded or broken verdict. |
| [triage](skills/triage/SKILL.md) | Groups alerts, assesses severity, decides ignore, ticket or incident. |
| [diagnose](skills/diagnose/SKILL.md) | Root cause from signals, changes and deploys; read-only. |
| [remediate](skills/remediate/SKILL.md) | A diagnosis to a reviewed change. |
| [postmortem](skills/postmortem/SKILL.md) | Blameless write-up; each action becomes a Finding. |
| [principles](skills/principles/SKILL.md) | The 23 standing rules, one reference file each. |

Skills name ports ("the forge", "the tracker"), never vendors. Vendor names are allowed only in
`skills/*/references/{forge,harness,engines}/` and `plugin/src/adapters/`.

## Playbooks

A playbook is the plan for one kind of work. The router picks one from the brief and runs its
stages; the Fleet plugin reads the same file to create one Task per stage.

| Group | Playbooks |
| --- | --- |
| deliver | investigate, design, feature (variants refactor, upgrade), bugfix, review, eval |
| operate | release, health-sweep, alert, incident |

Each playbook is markdown in two parts. The YAML frontmatter is the machine contract: stages
with their skill or playbook, typed outputs (`!` marks a required one), `mode: inline|task|off`,
`then:`, gates with their approval classes, options and `on_reject`, fan-out and `done_when`.
The body has one `## <stage>` section per stage, which the agent follows.
[`schemas/playbook.schema.json`](schemas/playbook.schema.json) defines the contract, and
[docs/playbooks.md](docs/playbooks.md) walks through it with a diagram.

Agents proceed without a person by default. A gate is asked only for an action in an approval
class (release, deploy, delete, archive, spend, permissions, irreversible user-visible choices,
anything against a stated instruction), and every other choice is a recorded ruling. The
`approval` and `merge` settings change that, from the Fleet resource or the brief.

Settings come from the repository (its gate and rules), then the Fleet resource that started
the work, then the brief. See [settings](skills/thurstack/references/settings.md).

## Static checks

`pnpm static` runs the static tier of the evals on every commit, in CI too:

- `SKILL.md` frontmatter follows the Agent Skills spec: the name matches its directory and the
  name format, the description is 1-1024 characters, and no field outside the spec appears.
- Relative links in markdown resolve, and links inside a skill stay inside that skill.
- The vocabulary rule: no vendor name outside the allowlisted folders. The vendor list and the
  allowlist live in [`evals/static/vocabulary.json`](evals/static/vocabulary.json).
- Every playbook's frontmatter matches the schema; its stage ids, gates and `on_reject` targets
  agree; every person gate names an approval class; every stage has a body section; and every
  skill a stage names exists under `skills/` or is listed in
  [`evals/static/pending-skills.json`](evals/static/pending-skills.json), the skills a later pull
  request adds. A pending skill that exists is reported, so the list only shrinks.

```sh
pnpm install
pnpm check        # type-check, format, static checks, tests
```

Node 22.20 or later and pnpm are required.

## Licence

MIT
