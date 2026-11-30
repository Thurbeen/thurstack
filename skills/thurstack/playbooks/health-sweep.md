---
name: health-sweep
group: operate
when: a scheduled health check of a scope
stages:
  - id: monitor
    skill: monitor
    outputs: {verdict: string!, findings: array!}
  - id: triage
    skill: triage
    mode: inline
    when: findings is not empty
    outputs: {severity: string!, decision: string!}
  - id: incident
    playbook: incident
    when: decision is incident
fanout: {scopes: subagents}
done_when:
  - every scope was checked
  - every finding is ignored with a reason, declared for a ticket, or handed to an incident
---

# Health sweep

A scheduled, read-only check of infrastructure and applications.

```text
monitor (subagent per scope) ─► triage ─► report | Finding → ticket | incident
```

## monitor

Run the monitor skill on each scope: nodes, workloads, capacity, certificates, quotas, backups,
drift from git; latency, traffic, errors and saturation against each service's objectives and
error budget.

## triage

Run the triage skill on the findings. `ignore` is reported with its reason, `ticket` is declared
as a Finding (the plugin files the ticket), `incident` continues below.

## incident

Start the incident playbook with the triage result quoted.
