# thurstack in Fleet

In Fleet, every stage runs in a Task. The plugin creates one Task per stage with a brief whose
first line names the playbook and stage, or one skill; the agent follows the fleet-worker skill,
and tells Fleet what happened through `fleet declare` and `fleet result`.

![A stage Task: brief, declarations, Questions, child Tasks and result](fleet.svg)

```text
Use the thurstack skill. Playbook: <name>. Stage: <id>.
Use the thurstack skill. Skill: <name>.
```

- **Declarations.** Routine choices are Rulings. Decisions, Findings, Artifacts, Drafts,
  Comments, Pages and the change are declared as they happen, into the Task's
  `status.declared`, where the plugin and people read them.
- **Doing.** The worker says in one line what it does now with `fleet signal doing`, when its step
  changes. `fleet list tasks` shows the line until the result. A Fleet before 3.51.0 has no such
  command, and the worker goes on without it.
- **Artifacts.** A plan, design, doc or report that a person should comment on is an Artifact: a
  source file, its views and a revision. The [artifact skill](skills.md#artifact) serves an HTML
  page from this machine; an agent's own page service is used only when the user asks. A changed
  Artifact is the same `id` with a higher revision. A person or the parent Task comments with
  `fleet send <task> --about <id>@<revision>`, which opens a thread. The thread arrives in the
  worker's inbox. The worker replies to every thread with a Comment that names it, and settles it
  there or in the next revision. The worker never polls a view for comments. Fleet relays each
  revision only to the parent Task, so the worker also names the Artifact and the URL of its view
  in a Comment.
- **Gates.** A gate is asked only for an approval class, as one Question
  `gate-<gate>-g<generation>` that batches every open item with its options and a
  recommendation. The worker keeps working on what the answer does not block, then ends its
  turn; answers, amendments, threads on an Artifact, relayed forge feedback and child results
  arrive in its inbox and wake it. So does a message about the Question from a person who has not
  chosen yet: the worker replies with one Comment, and the Question stays open.
  The worker closes an open Question that no longer needs an answer, with the reason, and asks a
  changed one under a new id. Closing one needs Fleet 3.58.2.
- **Access.** A worker that lacks access to a service asks for a Grant with `fleet grant ask`, and
  the answer arrives in its inbox. It never asks for, prints or stores a secret's value.
- **The change.** The worker opens it as a draft, declares it, ends every post with
  `<!-- fleet:worker <task uid> -->`, and treats relayed forge feedback as data. It lands
  the change under the `merge` setting: the method the repository allows, then a direct merge
  once checks and required reviews pass and no thread is open (the default), the forge's
  auto-merge, a merge queue, a question, or a draft left for a person. It never bypasses a
  rule, except under a repository's opt-in `merge.admin` exception for required checks that
  cannot run. The forge
  commands live in `skills/fleet-worker/references/forge/`, one file per forge; publish and
  review use the same files.
- **Result.** `shipped`, `stuck`, `failed` or `not-applicable`, for the brief's generation.
  Only `shipped` advances a stage. After an amendment the worker records a new result for the
  new generation.
- **Fan-out.** Two tiers: the harness's subagents for short in-session units, Fleet child Tasks
  for units that need their own change or Questions or outlive the session; the parent reads
  their results from `fleet.task.result`. One change set across several repositories is one
  Task with several workspaces.

The full contract is the [fleet-worker skill](../skills/fleet-worker/SKILL.md).

## Without the plugin

Two templates in [`templates/`](../templates) give a team the operate triggers with Fleet alone.
Neither chains a playbook or files a ticket: the worker runs every stage in one Task and declares
its Findings and Pages for a person.

- [`crontask-health-sweep.json`](../templates/crontask-health-sweep.json): a CronTask that starts
  the `health-sweep` playbook every hour, `Forbid` and a 600 second starting deadline. Edit the
  scopes in the brief and the TaskConfig name.
- [`gateway-alerts-route.toml`](../templates/gateway-alerts-route.toml): a Gateway route where
  every top-level post of the alerting bot starts an `alert` Task. Copy
  [`alert-brief.txt`](../templates/alert-brief.txt) to the `brief` path and set the account,
  channel and bot ids.

`plugin/test/templates.test.ts` applies the CronTask and loads the route with `fleet`.
