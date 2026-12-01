# Playbooks

A playbook says which stages a kind of work goes through, what each stage must produce, and
where the work may stop for a person. The router (`skills/thurstack`) reads it in a session; the
Fleet plugin reads the same frontmatter to create and chain Tasks. One file serves both, so they
cannot drift apart.

## How the playbooks connect

```mermaid
flowchart LR
  router{router} -->|a playbook fits| deliver
  router -->|a playbook fits| operate
  router -->|none fits| adhoc[ad-hoc work]
  refine -.unclear request.-> adhoc
  alert -.unclear failure.-> adhoc
  incident -.unclear failure.-> adhoc
  subgraph deliver
    investigate
    design -->|approval?| feature
    design -.runs inline.-> investigate
    feature
    bugfix
    review
    eval
  end
  subgraph operate
    release
    health-sweep
    alert
    incident
  end
  feature -->|after merge| release
  bugfix -->|after merge| release
  release -->|degraded| bugfix
  release -->|"broken (rollback?)"| incident
  health-sweep -->|incident| incident
  alert -->|incident| incident
```

When no playbook fits, the router works it out itself: it writes an ad-hoc playbook in the
contract below, keeps it outside the checkout (a Draft in Fleet), and runs each unit as a
hypothesis. refine and a diagnosis hand over to it when the request or the failure stays
unclear.

A Fleet brief can also name one skill instead of a playbook (`Use the thurstack skill. Skill:
unslop.`); that skill runs alone, with no stages or gates.

A solid arrow is a stage whose `playbook:` starts another playbook. A label ending in `?` is a
gate that is asked only when its approval class applies.

## The feature playbook, stage by stage

![The feature playbook: stages, Tasks and gates](playbooks.svg)

refine's outputs pass to build's brief, quoted. `build → publish` is one stage with `then:`
because it is one deliverable. review and learn run `inline` in the build Task, so the draft
change leaves draft only after a fresh subagent has reviewed it and the `Solution:` note is in.
The review stage is publish's own review step, so it runs once, and publish's Land section runs
the `merge` gate: feedback answered, then ready and merge under the `merge` setting. release is
a chained playbook: the plugin starts it once the change merged, and it follows the change live.

## The contract

| Field | Meaning |
| --- | --- |
| `name`, `group`, `when` | The file name, `deliver` or `operate`, and the line the router matches. |
| `variants` | Named variants, each with its own `when` line and a `## Variant: <name>` section. |
| `stages[].skill` | The skill that runs the stage; `build#learn` runs one section of a skill. |
| `stages[].playbook` | Another playbook the stage starts. With neither, the body section runs it. |
| `stages[].mode` | `task` (default): own Task. `inline`: the previous stage's Task. `off`: skipped. |
| `stages[].then` | A skill that follows in the same Task, for the same deliverable. |
| `stages[].when` | The stage runs only when this holds. |
| `stages[].outputs` | Fleet types `string`, `number`, `boolean`, `array`, `object`; `!` is required. |
| `gates[].after` | The stage the gate follows. |
| `gates[].by` | `person` (default) or `forge`: the forge's checks and required reviews decide. |
| `gates[].approval` | The approval classes the gate guards. Required on a person gate. |
| `gates[].options`, `on_reject` | The first option continues; each other one goes to a stage or `end`. |
| `fanout` | Kinds of units and their tier: `subagents` or `child-tasks`. |
| `done_when` | Every condition that must hold before the work is done. |

[`schemas/playbook.schema.json`](../schemas/playbook.schema.json) is the source of truth. The
static checker validates every playbook against it on every commit.

## When the work stops for a person

Agents proceed by default (the `proceed-by-default` principle). A gate is asked only when the
work falls in one of the gate's approval classes and the `approval` setting still lists that
class; otherwise the agent records a ruling and continues.

| Class | Covers |
| --- | --- |
| `release` | Cutting a release or a tag. |
| `deploy` | Changing what runs in an environment, rollback included. |
| `delete` | Deleting data, resources, branches or history. |
| `archive` | Archiving a repository, project or resource. |
| `spend` | Anything that costs money. |
| `permissions` | Granting, removing or widening access. |
| `irreversible-user-visible` | A choice users will see that is hard to reverse. |
| `contradicts-instruction` | Anything against a stated instruction. |

`merge.flow: direct` (the default) marks a change ready and merges it once its checks and
required reviews pass, with the method the repository allows; `auto-merge` and `queue` hand the
merge to the forge, `ask` makes it a question and `draft` leaves it to a person. An
administrator merge happens only under a repository's opt-in `merge.admin` exception
([merge](../skills/fleet-worker/references/merge.md)).

In Fleet, a gate is one declared Question whose answer arrives in the Task's inbox
([thurstack in Fleet](fleet.md)).
