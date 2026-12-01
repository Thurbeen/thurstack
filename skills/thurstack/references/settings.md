# Settings

A project that uses thurstack adds no settings file, and thurstack adds no file of its own to
the project. Each source below overrides the one before it.

```text
detected from the repository  ─►  Fleet resource spec  ─►  the brief
(gate, rules)                     (WorkSource, ReviewSource,    (one Task)
                                   MonitorSource: settings:)
```

Merge rules: a scalar overrides, a list appends, and a list tagged `!replace` replaces. The
repository's own rules files always apply.

## Detected from the repository

- **gate**: the commands the repository already runs to check a change, read from its CI
  workflows, Makefile, justfile, package scripts or build tool. Run them as they are.
- **rules**: the repository's agent guide, contributing guide and similar files.
- **project know-how**: the project's own skills and agents (verification, review, monitoring,
  tests, docs, postmortems), when it has them (`knowledge-lives-in-the-project`).

## Keys

| Key | Default | Meaning |
| --- | --- | --- |
| `playbooks.default` | classified from the request | The playbook when the brief names none. |
| `stages.<id>` | the playbook's `mode` | `inline`, `task` or `off` for one stage. |
| `gates.<id>` | `auto` | `auto` asks only when an approval class applies; `person` always asks; `off` never asks. |
| `approval` | the eight classes below | The action classes that need a person. |
| `merge.flow` | `direct` | How the change lands: `direct` merges once checks and required reviews pass; `auto-merge` uses the forge's auto-merge; `queue` its merge queue; `ask` makes merging a question; `draft` leaves the change a draft for a person. `merge: auto` and `merge: ask` are the older names of `direct` and `ask`. |
| `merge.method` | the first of `squash`, `rebase`, `merge` the forge allows | The merge method. One the forge does not allow stops the work at publish's preflight, naming both. |
| `merge.admin` | none | The opt-in administrator-merge exception for required checks that cannot run: `allow`, `reason`, `until`. Never the default. |
| `facts` | none | Statements the work takes as given, such as "payments is in audit scope". |
| `gate` | detected | `[{name, run}]` commands that check a change; a list appends to the detected gate, `!replace` replaces it. |
| `review.mode` | `inline` | `inline`: a fresh subagent reviews the local branch. `task`: a dedicated review Task. `off`: the forge's people review. |
| `review.post` | `false`; `true` under `review.mode: task` | Post the review on the change: one summary and one thread per finding. |
| `review.engine` | the pinned engine when it runs, else `generic` | What reviews an opened change: an engine under the review skill's `references/engines/`, or `generic`, the review skill's own steps. |
| `review.approveAt` | none | Approve on the forge when the review's confidence reaches this score with nothing open. Without it nothing is approved. |
| `learn` | `true` | End feature and bugfix with a `Solution:` note. |
| `release.soak` | from the WorkSource or MonitorSource `release` | How long the release check watches, in rounds the plugin sends as amendments. |

A brief can say the same in words: "review: task", "skip learn", "merge.flow: ask".

The `merge` keys, the flows, and the administrator exception with its conditions and how to
remove it are in the fleet-worker skill's `references/merge.md`.

## approval

The default list, and what each class covers:

| Class | Covers |
| --- | --- |
| `release` | Cutting a release or a tag. |
| `deploy` | Changing what runs in an environment, rollback included. |
| `delete` | Deleting data, resources, branches or history. |
| `archive` | Archiving a repository, project or resource. |
| `spend` | Anything that costs money. |
| `permissions` | Granting, removing or widening access. |
| `irreversible-user-visible` | A choice users will see that is hard to reverse. |
| `contradicts-instruction` | Anything that goes against a stated instruction. |

Removing a class turns the gates that guard only that class into rulings. Anything beyond what
the repository's merge policy allows still needs a person, whatever this list says.

```yaml
settings:
  approval: !replace [release, deploy, delete, spend, permissions, contradicts-instruction]
  merge: {flow: direct, method: rebase}
  review: {mode: inline, post: false}
```
