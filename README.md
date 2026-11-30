# thurstack

A software-factory skill set for coding agents, built for the Fleet orchestrator and neutral about
everything else: the agent harness, the forge, the ticket tracker and the monitoring stack.

> Status: under construction. The router, the playbooks, the other skills and the Fleet plugin
> land in the pull requests that follow.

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

| Skill                                   | What it holds                                        |
| --------------------------------------- | ---------------------------------------------------- |
| [principles](skills/principles/SKILL.md) | The 23 standing rules, one reference file each.      |

Skills name ports ("the forge", "the tracker"), never vendors. Vendor names are allowed only in
`skills/*/references/{forge,harness,engines}/` and `plugin/src/adapters/`.

## Static checks

`pnpm static` runs the static tier of the evals on every commit, in CI too:

- `SKILL.md` frontmatter follows the Agent Skills spec: the name matches its directory and the
  name format, the description is 1-1024 characters, and no field outside the spec appears.
- Relative links in markdown resolve, and links inside a skill stay inside that skill.
- The vocabulary rule: no vendor name outside the allowlisted folders. The vendor list and the
  allowlist live in [`evals/static/vocabulary.json`](evals/static/vocabulary.json).

```sh
pnpm install
pnpm check        # type-check, format, static checks, tests
```

Node 22.20 or later and pnpm are required.

## Licence

MIT
