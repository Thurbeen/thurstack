---
name: monitor
description: >-
  Reads live signals for a scope or a release and returns a verdict of healthy, degraded or
  broken with findings: service objectives, error budgets, baselines, infrastructure state, and
  each acceptance criterion checked against the live system by read-only means. Use for a
  scheduled health check, to follow a rollout after a merge or a new version, or whenever
  someone asks whether a system or a change is working where it runs.
license: MIT
---

# Monitor

Look at a live system and say, with evidence, whether it is healthy. Read-only: monitor never
changes what runs.

## Inputs

- **A scope**: services, clusters, environments, with their objectives. From the MonitorSource,
  the settings or the brief.
- **Or a release**: acceptance criteria, touched paths and flags, the version (or release
  notes), the environment, the soak window.

## Steps

1. **Find the signals** through the telemetry and platform ports configured for the place:
   metrics, logs, traces, the platform's own state. Read-only credentials only.
2. **Infrastructure**: nodes, workloads, capacity, certificates, quotas, backups, drift from
   what git says should run.
3. **Applications**: latency, traffic, errors and saturation against each objective and its
   error budget, compared with the same window a day and a week earlier.
4. **For a release**: follow the rollout until the version runs; check each acceptance
   criterion live with a synthetic request, the flag state, a log line or a new metric (one
   subagent per criterion); compare the four signals on the touched paths before and after.
   One round per turn: report it and end the turn; the next round arrives as an amendment.
5. **Verdict**: `healthy` (every check holds), `degraded` (a check fails but users are mostly
   served), `broken` (users are failing, or an objective's budget is burning fast).

## Outputs

| Output | Content |
| --- | --- |
| `verdict` | `healthy`, `degraded` or `broken`. |
| `checks` | Each check: what was read, the query or request, the value, pass or fail. |
| `findings` | Each problem with its evidence; declare each as a Finding in Fleet. |

Principles: `read-only-first`, `prove-it-works`, `report-faithfully`, `wait-in-the-inbox`,
`vendor-neutral`.
