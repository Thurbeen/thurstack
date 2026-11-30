---
name: remediate
description: >-
  Turns a diagnosis into a reviewed change that fixes the cause: infrastructure code,
  configuration, a revert or application code, proven before it ships. Use after diagnose has
  found a root cause in a live system, or when an incident needs its lasting fix.
license: MIT
---

# Remediate

Fix the cause through git, never by hand on the live system.

## Steps

1. **Find where the cause lives**: the repository and paths of the code, infrastructure
   definition or configuration that produces it. A live state that differs from git is drift:
   the fix brings git and the live state back together.
2. **Pick the smallest safe fix.** A revert of the change that caused it beats new code when it
   is clean. Record the choice as a ruling.
3. **Build it test first** with the build skill: a test, plan or dry run that shows the problem,
   then the fix that clears it. For infrastructure, attach the plan or diff of what will change.
4. **Publish** it as a reviewed change. Deploying it is the forge's and the platform's job,
   behind the `deploy` approval class.

## Outputs

`changeUrl`: the change, with the diagnosis quoted in its description.

Principles: `change-through-git`, `smallest-blast-radius`, `test-first`, `root-cause`.
