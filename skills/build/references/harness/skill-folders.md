# Project skill folders

Where a repository keeps its project-local skills, so build can find a `verify-*` skill.

| Folder | Read by |
| --- | --- |
| `.agents/skills/<name>/SKILL.md` | the shared location: Codex, Cursor, Gemini CLI, OpenCode, Copilot |
| `.claude/skills/<name>/SKILL.md` | Claude Code |

Look in both. When both hold a `verify-*` skill with the same name, use the one in
`.agents/skills/`. When several `verify-*` skills exist, use the one whose description matches
the part of the product the change touches, and record the choice as a ruling.
