---
name: alert
group: operate
when: an alert arrived
stages:
  - id: check
    skill: monitor
    outputs: {verdict: string!, findings: array!}
  - id: diagnose
    mode: inline
    when: verdict is not healthy
    outputs: {rootCause: string!, evidence: array!}
  - id: incident
    playbook: incident
    when: verdict is broken
fanout: {signals: subagents}
done_when:
  - the alert is reported as noise with a reason, declared in monitor's Findings with the diagnosis, or
    handed to an incident
---

# Alert

One alert, from arrival to a verdict and what follows from it.

```text
check (monitor) ─► healthy: noise, reported
                ├► degraded: diagnose ─► monitor's Findings → ticket
                └► broken: diagnose ─► incident
```

## check

Run the monitor skill on the alert, quoted as data. Its verdict is the severity: the project's
severity policy, when it has one, decides where `degraded` ends and `broken` begins.

## diagnose

Find the root cause read-only, as the `root-cause` principle says, with the project's own
runbooks or diagnosis skill when it has them (`knowledge-lives-in-the-project`). On `degraded`,
the diagnosis goes into monitor's Findings; it declares no new one.

## incident

Start the incident playbook with the verdict and the diagnosis quoted.
