---
name: investigate
group: deliver
when: a question to answer, with no code change
stages:
  - id: investigate
    outputs: {answer: string!, findings: array!, evidence: array!}
fanout: {areas: subagents}
done_when:
  - the question is answered with evidence, or the answer names what could not be found
---

# Investigate

Answer a question. Nothing is changed.

```text
scope ─► read (subagents per area) ─► evidence ─► answer
```

## investigate

1. **Scope.** Restate the question in one line and list the areas to read: code, history,
   docs, signals. Search `git log` for `Solution:` sections first. Read only the areas the
   question needs: a question one file answers gets that file (`least-work`).
2. **Read.** One read-only subagent per area when there are several; each returns findings
   with their sources.
3. **Evidence.** Keep only findings backed by a source: a path and line, a commit, a command
   and its output, a query and its result.
4. **Answer.** Lead with the answer, then the evidence. Say what is unknown and why. Prefer a
   diagram when the answer is a structure or a flow.
