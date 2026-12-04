---
name: bugfix
group: deliver
when: existing behaviour is wrong
stages:
  - id: reproduce
    outputs: {reproduction: string!, rootCause: string!, unchangedBehaviour: array!}
  - id: fix
    skill: build
    mode: inline
    then: publish
    outputs: {changeUrl: string!, evidence: array!}
  - id: review
    skill: review
    mode: inline
    outputs: {verdict: string!, confidence: number}
  - id: learn
    skill: build#learn
    mode: inline
    when: the learn setting is on
  - id: release
    playbook: release
gates:
  - id: behaviour
    after: reproduce
    approval: [irreversible-user-visible, contradicts-instruction]
    when: the fix changes behaviour people rely on
    options: [approve, revise, drop]
    on_reject: {revise: reproduce, drop: end}
  - id: merge
    after: learn
    by: forge
fanout: {search: subagents}
done_when:
  - the reproducing test fails before the fix and passes after it
  - the change is merged
  - the release check is healthy
---

# Bugfix

Wrong behaviour, from a report to a merged fix that is checked working where it runs.

```text
reproduce ─[behaviour?]─► fix → publish ─► review ─► learn ─[merge: forge]─► release
```

## reproduce

Search `git log` for `Solution:` sections about the same area first. Write an end-to-end test
that reproduces the report and see it fail for the reason the report describes. Find the root
cause, not the first place the symptom shows; bisect or search with subagents when the history
is long. List the behaviour the fix must leave unchanged.

The `behaviour` gate is asked only when the fix would change behaviour people rely on and that
change is in an approval class. Otherwise record a ruling.

## fix

Run the build skill with the reproducing test as its first test, then publish opens the change
as a draft. When the project has its own verification skill or agent, its recipe for the affected feature
shows the report no longer happens, alongside the test.

## review

Run the review skill, inline by default, as in the feature playbook: a fresh subagent reviews
the local branch and the findings are fixed before the change leaves draft.

## learn

Add a `Solution:` note, after `## Testing` and not a heading, to the change description and the
final commit message: the root cause and how to spot it next time, run through the unslop skill.
Then the `merge` gate, run by publish's Land section as in the feature playbook.

## release

The release playbook follows the fix into each environment and checks the report no longer
happens there.
