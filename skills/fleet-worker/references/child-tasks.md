# Child Tasks

The second tier of fan-out: a unit that needs its own change, its own Questions, or that
outlives the session runs in a Fleet child Task. Short in-session units stay with the harness's
subagents (the `fan-out` principle).

```text
units ─► own change, own Questions, or outlives the session?
           │ yes                                   │ no
           ▼                                       ▼
   child Task per unit                      harness subagents?
   parent labels, apply --create-only         │ yes            │ no
   subscribe to fleet.task.result             ▼                ▼
   read each child's change                 one per unit     one after another,
   from its status.declared                 writers: own     same steps
   waves keep the inbox under 20            worktree; fresh
                                            reviewer each
```

One change set across several repositories is not a fan-out: it is one Task whose `workspace`
lists every repository's URL.

## 1. Create the children

Name each child after the parent, `<parent>-<unit>`, so one subscription covers them all. Copy
the parent's `harness`, `host` and `configRef`. The brief opens with the preamble for the
child's work and carries the settings the child needs (`approval`, every `merge` key), since the child
reads only its own brief.

```json
{
  "apiVersion": "fleet/v1alpha1",
  "kind": "Task",
  "metadata": {
    "name": "<parent>-export-api",
    "labels": {
      "gateway.fleet.dev/parent": "<parent>",
      "gateway.fleet.dev/parent-uid": "<parent uid>",
      "thurstack.dev/playbook": "feature"
    }
  },
  "spec": {
    "harness": "<parent's harness>",
    "host": "<parent's host>",
    "brief": "Use the thurstack skill. Playbook: feature. Stage: build.\n\n<the unit, its acceptance criteria and the plan's decisions, quoted>",
    "workspace": ["git+<repository url>#<base branch>"],
    "dispatch": true,
    "outputs": {"changeUrl": {"type": "string", "required": true}}
  }
}
```

```sh
fleet apply --create-only -f <child>.json
```

`--create-only` refuses a name already taken (exit 5) and never updates one, so a restarted
parent cannot overwrite a child it made before: on exit 5, read that child's status and go on
(`idempotent-steps`). Fleet accepts the parent labels only at creation and only together; with
them, the child's Questions, Comments, Drafts, Artifacts and result reach the parent's inbox
and never a chat thread.

## 2. Hear their results

Subscribe once, before the first child starts:

```sh
fleet event subscribe <parent> --board fleet --type fleet.task.result --subject '<parent>-*'
```

Then end the turn. A notice arrives with a count and a `seq` range; read the events with
`fleet event list --board fleet --type fleet.task.result --after <seq>`. The child relay may
deliver the same result too: the child's own status is the truth.

```sh
fleet get task <child>
```

- `status.result`: its outcome, generation, summary and outputs.
- `status.declared`, entries of kind `ChangeRequest`: the change it opened, by `url`.

A child's summary or declaration over 4000 bytes is not quoted in the relay; read it with
`fleet get task <child>`.

## 3. Answer their Questions

A child's Question reaches the parent's inbox. When the answer is already in the parent's brief,
its settings or a parent Ruling, answer it:

```sh
fleet send <child> --answers <question id> "<the answer and why>"
```

Otherwise put it in the parent's own gate Question, batched with the parent's other open items,
and pass the answer down the same way. An answer to a Concluded child re-opens it as an
amendment, so its next result reaches the parent again.

Each revision of a child's Artifact reaches the parent's inbox with its title, its summary, the
URL of each view and the command that comments on that revision. To comment on it or ask about
it, open a thread; the child replies with a Comment, which is relayed back with its thread id:

```sh
fleet send <child> --about design@2 --anchor "writes go through the queue" "Why not a direct write?"
fleet send <child> --thread t-2 "Then say so in the design."
```

`--about <id>@<revision>` names the revision the relay gave; without `@<revision>` the thread
is on the current revision. `--anchor` quotes the text the message is about, and is optional.
Fleet refuses an Artifact id and revision the child has not declared, and a thread the child
does not have. Only the child settles a thread.

## 4. Waves

The parent's inbox refuses appends past 20 entries still to deliver, and every child can send a
Question, Comments, Drafts, Artifacts and a result. Start children in waves no larger than the inbox can
take (at most 10 open at a time leaves room for a Question and a result each), and start the
next wave once the last one's results are read. A parent has at most 200 children; split deeper
past that. Subscriptions count against 16 per Task: keep the one prefix subscription.

## 5. Finish

The parent's result waits for every child it needs. A child that ended `stuck` or `failed` is
the parent's to handle: retry it with an amendment, take the unit back, or report it. Never
report `shipped` over a failed child. List each child, its outcome and its change in the
parent's summary or outputs.
