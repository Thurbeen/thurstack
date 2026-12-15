---
name: design
group: deliver
when: the approach is unclear, or the work spans several repositories
stages:
  - id: investigate
    playbook: investigate
    mode: inline
  - id: options
    mode: inline
    outputs: {options: array!}
  - id: design
    mode: inline
    outputs: {designUrl: string!, decision: string!}
  - id: feature
    playbook: feature
gates:
  - id: approval
    after: design
    approval: [irreversible-user-visible, contradicts-instruction, spend, permissions]
    when: the recommended design falls in a listed approval class
    options: [approve, revise, drop]
    on_reject: {revise: options, drop: end}
fanout: {sources: subagents}
done_when:
  - a design is recorded with its decision
  - the feature playbook has started from it, or the work was dropped
---

# Design

Choose an approach before building it.

```text
investigate ─► options ─► design ─[approval?]─► feature
```

## investigate

Run the investigate playbook in this Task on the problem: what exists, what constrains the
choice, what was tried before (`Solution:` sections in `git log`).

## options

Two or three real options, each with what it costs to build and run, what it risks, and what it
rules out. Drop options that fail a stated constraint, and say why.

## design

Recommend one option. Write the design: the problem, the decision and its reason, a diagram,
the pieces and their interfaces, the acceptance criteria, and what is left out. Run the unslop
skill on it. In Fleet, declare it as an Artifact of type `design` (the fleet-worker skill has
the fields). `designUrl` is the URL of its first render, or the path of its source when it has
no render. Fleet shows an Artifact only to a parent Task, so also declare a Comment that names
the design and `designUrl`, and put `designUrl` in the text of the `approval` Question.

The `approval` gate is asked only when the recommended design falls in an approval class;
otherwise the recommendation is a ruling and the work goes on.

## feature

Start the feature playbook with the design passed in, quoted. Work across several repositories
is one change set: one Task with several workspaces, not one Task per repository.
