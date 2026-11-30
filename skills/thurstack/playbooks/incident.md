---
name: incident
group: operate
when: a declared incident
stages:
  - id: page
    outputs: {timeline: array!}
  - id: diagnose
    skill: diagnose
    mode: inline
    outputs: {rootCause: string!, evidence: array!}
  - id: mitigate
    mode: inline
    when: a mitigation exists that is smaller than the fix
    outputs: {mitigation: string}
  - id: remediate
    skill: remediate
    then: publish
    outputs: {changeUrl: string!}
  - id: postmortem
    skill: postmortem
    outputs: {docPath: string!, actions: array!}
gates:
  - id: live-write
    after: diagnose
    approval: [deploy, delete, permissions, spend]
    when: the mitigation writes to a live system
    options: [approve, skip, take-over]
    on_reject: {skip: remediate, take-over: end}
  - id: merge
    after: remediate
    by: forge
fanout: {signals: subagents}
done_when:
  - the impact has stopped
  - the remediation is merged, or a ruling says none is needed
  - the postmortem is written and every action is declared as a Finding
---

# Incident

Stop the impact, fix the cause through a reviewed change, and learn from it.

```text
page ─► diagnose ─[live-write?]─► mitigate ─► remediate → publish ─[merge: forge]─► postmortem
```

The place is read-only. Every write to a live system is the `live-write` gate; every lasting fix
is a reviewed change. A person can take over at any time by saying so in the inbox.

## page

Declare a Page with the severity, the impact and what is known. The plugin pages through the
paging adapter; answers come back in the inbox. Paging does not block the work: diagnosis starts
at once. Start the timeline.

## diagnose

Run the diagnose skill with one subagent per signal. Add each step to the timeline.

## mitigate

Pick the action that can hurt the least: a flag off, a rollback, a scale-up. Any write to a live
system waits for the `live-write` gate, asked as one Question with the action, its blast radius,
how to undo it, and a recommendation.

## remediate

Run the remediate skill: the lasting fix as a reviewed change, then publish. With no review
stage after it here, publish runs its own inline review before the change leaves draft. A
rollback that is already merged elsewhere counts.

## postmortem

Run the postmortem skill: blameless, with the timeline, the root cause and the actions. Each
action is declared as a Finding, which becomes a ticket.
