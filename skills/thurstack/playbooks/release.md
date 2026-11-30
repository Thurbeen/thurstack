---
name: release
group: operate
when: a merged change or a new version reached an environment
stages:
  - id: watch
    skill: monitor
    outputs: {verdict: string!, checks: array!, findings: array}
  - id: bugfix
    playbook: bugfix
    when: verdict is degraded
  - id: incident
    playbook: incident
    when: verdict is broken
gates:
  - id: rollback
    after: watch
    approval: [deploy]
    when: verdict is broken
    options: [rollback, keep]
    on_reject: {keep: incident}
fanout: {criteria: subagents, environments: subagents}
done_when:
  - the change reached every environment in scope
  - every acceptance criterion was checked live
  - the verdict is healthy at the end of the soak window
---

# Release

Follow a change or a new version into each environment and decide whether it works there.

```text
watch (round 1 … n over the soak window) ─► healthy: done
                                         ├► degraded: Finding + bugfix
                                         └► broken: [rollback?] ─► incident
```

## watch

The brief carries the acceptance criteria, the touched paths and flags, and the version; for a
version thurstack did not make, the release notes instead. Run the monitor skill on it:

1. Follow the rollout until the version runs in the environment.
2. Check each acceptance criterion against the live system by read-only means: a synthetic
   request, the flag state, logs, a new metric. One subagent per criterion. When the
   repository's `verify-*` skill can point its Drive at the environment, its read-only
   recipes are a valid check; never its recipes that write.
3. Compare latency, traffic, errors and saturation on the touched paths before and after.

Never sleep through the soak window. Report this round's verdict, run through the unslop skill,
and end the turn; in Fleet the plugin amends the same Task for the next round.

## bugfix

On `degraded`: declare a Finding and start the bugfix playbook, linked to the change. A later
round that finds both already there adds neither (`idempotent-steps`).

## incident

On `broken`: the `rollback` gate asks whether to roll back, because a rollback changes what runs
(`deploy`). Then start the incident playbook either way.
