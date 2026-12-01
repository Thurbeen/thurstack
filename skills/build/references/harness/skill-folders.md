# Project skill folders

Where a repository keeps its own skills and agents, so a stage can find the project's
know-how (`knowledge-lives-in-the-project`): a verification skill, review agents, a test or
docs skill, runbooks.

| Folder | Read by |
| --- | --- |
| `.agents/skills/<name>/SKILL.md` | the shared location: Codex, Cursor, Gemini CLI, OpenCode, Copilot |
| `.claude/skills/<name>/SKILL.md` | Claude Code |
| `.claude/agents/<name>.md` | Claude Code subagents |
| `AGENTS.md`, `CLAUDE.md` | every harness: the guides that point to the rest |

Look in all of them. When two folders hold a skill with the same name, use the one in
`.agents/skills/`. When several match, use the one whose description matches the part of the
product the change touches, and record the choice as a ruling.
