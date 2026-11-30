# Project skill folders

Where a repository keeps its project-local skills, so build can find a `verify-*` skill.

| Folder | Read by |
| --- | --- |
| `.agents/skills/<name>/SKILL.md` | the shared location: Codex, Cursor, Gemini CLI, OpenCode, Copilot |
| `.claude/skills/<name>/SKILL.md` | Claude Code |

Look in both. When both hold a `verify-*` skill with the same name, use the one in
`.agents/skills/`. When several `verify-*` skills exist, use the one whose description matches
the part of the product the change touches, and record the choice as a ruling.

## Writing a project skill

create-verification-skill writes its `verify-<app>` skill to `.agents/skills/verify-<app>/`.
When the team uses Claude Code (the repository has `.claude/` or `CLAUDE.md`, or the request
came from Claude Code), which reads only `.claude/skills/`, also add a relative symlink in the
same change:

```sh
mkdir -p .claude/skills
ln -s ../../.agents/skills/verify-<app> .claude/skills/verify-<app>
```

Add nothing for the other harnesses: they read `.agents/skills/`.
