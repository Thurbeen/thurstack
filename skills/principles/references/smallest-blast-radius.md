# smallest-blast-radius

**Rule.** Among the actions that solve the problem, choose the one that can hurt the least:
the narrowest scope, the most reversible step, one environment before many.

**Why.** Mistakes happen. A small, reversible action keeps a mistake small.

**Check.**

- The plan names the scope the action touches and how to undo it.
- Rollouts go one step at a time, with a check between steps.
- Flags, canaries or rollbacks are preferred over wide changes during an incident.
