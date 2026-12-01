# WorkSource

Turns tracker tickets into work. Applied by a person.

Every `pollMs` it lists the open tickets of a tracker project that carry
every intake label, and creates one `WorkItem` per ticket, named `wi-<ticket>-<hash>`. The
ticket's type picks the playbook. When a ticket leaves the listing (closed, or a label removed),
the source deletes its `WorkItem`, whose finalizer retires its Tasks and posts a last comment.
An Unknown listing deletes nothing, and neither does an empty one while WorkItems exist: that
raises `NeedsAttention` (`EmptyListing`); a second empty listing in a row retires them, as
when the last ticket closes.

```json
{
  "apiVersion": "fleet/v1alpha1",
  "kind": "WorkSource",
  "metadata": {"name": "app"},
  "spec": {
    "tracker": {"adapter": "fake", "project": "acme/app"},
    "intake": {"labels": ["thurstack"]},
    "workspace": ["git+https://forge.example/acme/app.git#main"],
    "playbooks": {"default": "feature", "bug": "bugfix", "spike": "skill:thurstack"},
    "tasks": {"default": {"taskConfig": "work"}, "release": {"taskConfig": "operate"}},
    "settings": {"merge": "auto", "review": {"mode": "inline"}},
    "release": {"platform": {"adapter": "fake"}, "environments": ["prod"], "soakMs": 3600000, "rounds": 3},
    "capacity": {"maxActive": 3},
    "route": "eng"
  }
}
```

| Field | Default | Meaning |
| --- | --- | --- |
| `tracker` | required | `adapter`, `project`, optional `apiUrl` and `tokenEnv`. |
| `intake.labels` | none | A ticket must carry every one. |
| `intake.types` | any | Only tickets of these types. |
| `workspace` | required | The workspace URLs of every stage Task: one change set across several repositories is one list. |
| `playbooks` | required | Ticket type to playbook, with `default` for the rest. `skill:<name>` runs that one skill in one Task; `skill:thurstack` lets the router classify it, or work it out ad hoc when no playbook fits. A ticket with no match is excluded. |
| `tasks.<stage>`, `tasks.default` | Fleet's default | `taskConfig` and `host` (the place) of the stage Tasks. |
| `settings` | none | The settings every brief carries: `approval`, `merge` (`flow`, `method`, `admin`; `flow: draft` needs `ready.policy: null`), `gates`, `stages`, `review` (`mode`, `post`, `engine`, `approveAt`, `source`), `learn`, `facts`, `gate`. See [settings](../../skills/thurstack/references/settings.md). `review.mode: task` needs `review.source`. |
| `ready.policy` | Fleet's `[forge]` default | The ready policy set on each stage Task's `spec.forge.draft.policy`; `null` turns mark-ready off. |
| `release.platform` | none | The platform adapter that says where a merged change runs. Without it the release check starts at the merge. |
| `release.environments` | any one | The environments the change must reach before the check starts. |
| `release.soakMs`, `release.rounds` | 1 hour, 3 | The soak window and how many check rounds fill it. |
| `release.pollMs` | `300000` | How often the platform is asked while the change rolls out. |
| `paging` | none | `adapter`, `target`, `severities` (default `critical`, `high`): where a declared Page goes. |
| `capacity.maxActive` | `3` | Stage Tasks of this source running at once; the others wait with `dispatch: false`. |
| `route` | none | The Gateway route for the stage Tasks' Questions (label `gateway.fleet.dev/route`). |
| `pollMs` | `300000` | How often the tracker is listed; at least 60000. |

## Status

| Field | Meaning |
| --- | --- |
| `phase` | Always `Listing`. |
| `observedGeneration` | The spec generation the last pass read. |
| `tickets.<key>` | A listed ticket: `url`, `type`, its `item` or the filter that `excluded` it. |
| `listedAt`, `unknown` | The last complete listing; why and when the last try failed. |
| `morePending` | Tickets wait for the next pass's 20 creates. |
| `emptyBefore` | The last listing was empty while WorkItems exist. |
| `conditions` | `Listed` and `NeedsAttention` (`StoreUnknown`, `EmptyListing`, `InvalidSpec` when `playbooks` is empty, `VerbRefused`), both on every pass. |

Code: `plugin/src/work-source.ts`. Tests: `plugin/test/work-source.test.ts`.

## Decisions

- **The ticket's type picks the playbook**, through `playbooks`, so the router does not guess
  from the ticket text.
- **An empty listing is not trusted at once.** One empty listing while WorkItems exist raises
  `EmptyListing`; only a second in a row retires them, so a tracker outage does not delete
  running work.
