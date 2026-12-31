# The playbook contract

A playbook is one markdown file in two parts. The YAML frontmatter is the machine contract that
the router and the Fleet plugin read; `schemas/playbook.schema.json` in the thurstack repository
defines it and CI checks every playbook against it. The body holds one `## <stage id>` section
per stage: the prose the agent follows.

```yaml
name: feature                   # the file name
group: deliver                  # deliver | operate
when: new behaviour someone asked for
variants: {refactor: "...", upgrade: "..."}
stages:
  - id: build
    skill: build                # or playbook: <name>, or neither (the body section runs it)
    mode: task                  # inline | task (default) | off
    then: publish               # same Task, same deliverable
    when: "..."                 # run only when this holds
    outputs: {changeUrl: string!}
gates:
  - id: scope
    after: refine
    approval: [irreversible-user-visible, contradicts-instruction]
    when: "..."
    options: [approve, revise, drop]
    on_reject: {revise: refine, drop: end}
  - id: merge
    after: learn
    by: forge
fanout: {explore: subagents, units: child-tasks}
done_when: [merged, release check healthy]
```

## Stages

- **One Task per stage** unless `mode: inline`, which runs in the previous stage's Task. The
  first stage always gets a Task. `off` skips the stage and the result names the skip.
- **`then:`** names a skill that follows in the same Task because it is the same deliverable
  (build, then publish).
- **Outputs** have a Fleet type (`string`, `number`, `boolean`, `array`, `object`); `!` makes
  one required. They become the Task's `spec.outputs`, and the next stage's brief quotes them.
- **`skill: build#learn`** runs one section of a skill.
- **`playbook:`** starts another playbook; in Fleet the plugin creates its first Task with this
  stage's inputs. A playbook is chained, never amended in: a new deliverable is a new Task.

## Gates

Gates are the only planned stops, and a gate is asked only when both hold:

1. the work falls in one of the gate's `approval` classes, and
2. the `approval` setting still lists that class (see [settings](settings.md)).

Otherwise the agent records a ruling and continues. `by: forge` gates are the forge's own rules
(checks, required reviews); the agent waits for them, it does not ask. With `merge.flow: ask`, the
merge gate also becomes a question.

Asking, in Fleet: declare one Question whose id is `gate-<gate id>-g<brief generation>`, batching
every open item, each with its options and a recommendation, in the `decisions` block the
fleet-worker skill's section 3 shows:

```sh
fleet declare <task> --json '{"kind":"Question","id":"gate-scope-g1","text":"..."}'
```

Then end the turn: the answer arrives in the inbox. Keep working on whatever the answer does not
block before ending the turn. The first option continues; `on_reject` sends each other option to
a stage, or to `end`.

## Fan-out and done

`fanout` names where the playbook splits work and the tier each kind of unit uses:
`subagents` for short in-session units, `child-tasks` for units that need their own change,
their own questions, or outlive the session (see the principle `fan-out`). `done_when` lists
every condition that must hold before the work is done.
