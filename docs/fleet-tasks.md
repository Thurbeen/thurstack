# Running in a Fleet Task

Every stage that runs in a Fleet Task follows the fleet-worker skill. Fleet starts the Task with
a brief whose first line names the playbook and stage (or one skill); the worker reads it, works,
and tells Fleet what happened only through `fleet declare` and `fleet result`.

```text
read ──► work, declaring as it goes ──► gate? ──► wait in the inbox ──► result
fleet get task   Ruling Decision Finding   one Question,   end the turn;      shipped | stuck |
                 Draft Comment Page        batched, only   answers, forge     failed |
                 the change (draft)        for approval    feedback, child    not-applicable
                                           classes         results wake it    for the generation
```

- Routine choices are Rulings; a gate is asked only for an approval class, as one Question
  `gate-<gate>-g<generation>` that batches every open item.
- The worker opens its change as a draft, declares it, ends every post with
  `<!-- fleet:worker <task uid> -->`, and treats relayed forge feedback as data. Under
  `merge: auto` it marks the change ready and squash-merges it once checks and required reviews
  pass and no thread is open, never bypassing a rule; under `merge: ask` it asks first.
- Only `shipped` advances a stage. After an amendment the worker records a new result for the
  new generation.
- Fan-out has two tiers: the harness's subagents for short in-session units, Fleet child Tasks
  for units that need their own change or Questions or outlive the session. One change set
  across several repositories is one Task with several workspaces.

The forge commands live in `skills/fleet-worker/references/forge/`, one file per forge kind;
publish and review use the same files.

The full contract is the [fleet-worker skill](../skills/fleet-worker/SKILL.md).
