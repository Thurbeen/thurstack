---
name: feature
group: deliver
when: new behaviour someone asked for
variants:
  refactor: the same behaviour in a new shape
  upgrade: a dependency, runtime or toolchain moves to a newer version
stages:
  - id: refine
    skill: refine
    outputs: {decisions: array!, acceptance: array!, plan: object!, rulings: array}
  - id: build
    skill: build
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
  - id: scope
    after: refine
    approval: [irreversible-user-visible, contradicts-instruction, spend, permissions]
    when: refine left a Question that falls in a listed approval class
    options: [approve, revise, drop]
    on_reject: {revise: refine, drop: end}
  - id: merge
    after: learn
    by: forge
fanout: {explore: subagents, units: child-tasks}
done_when:
  - the change is merged
  - the change reached every environment in scope
  - the release check is healthy
---

# Feature

New behaviour, from a request to a change that is merged and checked working where it runs.

```text
refine ─[scope?]─► build → publish ─► review ─► learn ─[merge: forge]─► release
```

## refine

Run the refine skill. Its plan, acceptance criteria and decisions travel to build, quoted.
Routine scope and design questions become rulings. The `scope` gate is asked only when a
Question is left that falls in an approval class, batched into one Question with a
recommendation per item.

## build

Run the build skill on refine's plan: a failing end-to-end test first, then the change. Units
that need their own change go to child Tasks. The proof uses the project's own verification skill
or agent when it has one. Then publish opens the change as a draft. The draft stays a draft until review
and learn are done.

## review

Run the review skill. `mode: inline` by default: a fresh subagent with no build context reviews
the local branch, and the findings are fixed and pushed before the change leaves draft. This is
publish's review step; it does not run twice. Nothing is posted on the change unless
`review.post` is true. `review.mode: task` hands the change to a dedicated review Task
instead; `off` leaves review to the forge's people.

## learn

Add a short `Solution:` note, after `## Testing` and not a heading, to the change description and
the final commit message: what was surprising, what to reuse. Run the unslop skill on it. No file is
added to the repository.

Then the `merge` gate, which publish's Land section runs: feedback answered, then the forge's
checks and required reviews decide, and the `merge` setting lands it: under the default
`direct` flow the change is marked ready and merged with the method the repository allows once
they pass.

## release

After the merge, the release playbook follows the change into each environment and checks every
acceptance criterion live. Merged is not done.

## Variant: refactor

Behaviour must not change. Before touching the code, pin the current behaviour with tests that
pass, and keep them passing at every step. The acceptance criteria are those tests plus the new
shape.

## Variant: upgrade

Check the registry or release page for the latest stable version; never guess it. Read every
breaking change between the current and the target version and list the ones that touch this
repository in the plan. Upgrade one major version at a time when the changes are large.
