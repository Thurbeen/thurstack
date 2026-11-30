---
name: diagnose
description: >-
  Finds the root cause of a live problem from signals, recent changes and deploys, read-only,
  and backs it with evidence. Use after triage decides an alert matters, during an incident, or
  when someone asks why a system misbehaves in an environment.
license: MIT
---

# Diagnose

Explain why it broke, with evidence. Change nothing.

## Steps

1. **Prior knowledge.** Search `git log --grep='Solution:'` for the failing component, and past
   postmortems where the team keeps them.
2. **When did it start?** Find the first bad data point. List what changed around it: merged
   changes, deploys, flag flips, configuration, traffic, dependencies, the platform itself.
3. **Read in parallel.** One read-only subagent per signal (metrics, logs, traces, platform
   events, the change history); each returns facts with their query and timestamp.
4. **Hypotheses.** For each candidate cause, what it predicts and whether the evidence agrees.
   Keep the one every piece of evidence agrees with; say so when none does.
5. **Root cause, not symptom.** Ask why until the answer is something a change can fix.

When no hypothesis fits all the evidence and only an experiment can tell them apart, return
`rootCause` "unknown" with the evidence, and hand the hypotheses to the figure-it-out skill. Its
experiments run on a reproduction or a branch; a write to a live system still goes through the
playbook's gate.

## Outputs

| Output | Content |
| --- | --- |
| `rootCause` | The cause in one or two sentences, or "unknown" with what is missing. |
| `evidence` | Each fact: source, query or command, timestamp, value. |

Principles: `read-only-first`, `root-cause`, `prove-it-works`, `report-faithfully`, `fan-out`.
