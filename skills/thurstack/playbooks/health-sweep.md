---
name: health-sweep
group: operate
when: a scheduled health check of a scope
stages:
  - id: monitor
    skill: monitor
    outputs: {verdict: string!, findings: array!}
  - id: incident
    playbook: incident
    when: verdict is broken
fanout: {scopes: subagents}
done_when:
  - every scope was checked
  - every finding is declared for a ticket, or handed to an incident
---

# Health sweep

A scheduled, read-only check of every scope.

```text
monitor (subagent per scope) ─► healthy: report
                             ├► degraded: Finding → ticket
                             └► broken: incident
```

## monitor

Run the monitor skill on each scope, with the signals and objectives the project defines.
Each problem on a `degraded` scope is declared as a Finding; the plugin files the ticket.

## incident

On `broken`, start the incident playbook with the verdict and its findings quoted.
