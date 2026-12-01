---
name: incident
group: operate
when: a declared incident
stages:
  - id: page
    outputs: {timeline: array!}
  - id: diagnose
    mode: inline
    outputs: {rootCause: string!, evidence: array!}
  - id: mitigate
    mode: inline
    when: a mitigation exists that is smaller than the fix
    outputs: {mitigation: string}
  - id: fix
    skill: build
    then: publish
    outputs: {changeUrl: string!}
  - id: learn
    outputs: {actions: array!}
gates:
  - id: live-write
    after: diagnose
    approval: [deploy, delete, permissions, spend]
    when: the mitigation writes to a live system
    options: [approve, skip, take-over]
    on_reject: {skip: fix, take-over: end}
  - id: merge
    after: fix
    by: forge
fanout: {signals: subagents}
done_when:
  - the impact has stopped
  - the fix is merged, or a ruling says none is needed
  - every follow-up action is declared as a Finding
---

# Incident

Stop the impact, fix the cause through a reviewed change, and learn from it.

```text
page ─► diagnose ─[live-write?]─► mitigate ─► fix → publish ─[merge: forge]─► learn
```

The place is read-only. Every write to a live system is the `live-write` gate; every lasting fix
is a reviewed change. A person can take over at any time by saying so in the inbox. The
project's own incident runbooks and skills, when it has them, say how each stage is done here
(`knowledge-lives-in-the-project`).

## page

Declare a Page with the severity, the impact and what is known. The plugin pages through the
paging adapter; answers come back in the inbox. Paging does not block the work: diagnosis starts
at once. Start the timeline.

## diagnose

Find the root cause read-only, as the `root-cause` principle says, one subagent per signal. Add
each step to the timeline.

## mitigate

Pick the action that can hurt the least: a flag off, a rollback, a scale-up. Any write to a live
system waits for the `live-write` gate, asked as one Question with the action, its blast radius,
how to undo it, and a recommendation.

## fix

Run the build skill where the cause lives: application code, infrastructure code or
configuration, or a revert of the change that caused it, which beats new code when it is clean.
A live state that differs from git is drift: the fix brings them back together. Where no
end-to-end test can fail first, a plan or dry run that shows the problem plays its part; for
infrastructure, attach the plan or diff of what will change. Then publish,
with the diagnosis quoted in the description; with no review stage after it here, publish runs
its own inline review. Deploying it is the platform's job, behind the `deploy` approval class.
A rollback already merged elsewhere counts.

## learn

When the project has a postmortem skill or template, run it. Otherwise the generic minimum: the
result holds the impact, the timeline, the root cause and what to change, blameless, run
through the unslop skill; each follow-up action is declared as a Finding, which becomes a
ticket; and the Finding the principle asks for suggests the project add its own postmortem
skill.
