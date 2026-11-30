# MonitorSource

Starts the operate playbooks: a health sweep on a timer, an alert per firing alert, a release
check per new version. Applied by a person, for a read-only place.

```json
{
  "apiVersion": "fleet/v1alpha1",
  "kind": "MonitorSource",
  "metadata": {"name": "prod"},
  "spec": {
    "scopes": [{"name": "app", "objectives": ["99.9% of requests succeed over 30 days"]}],
    "sweep": {"everyMs": 3600000},
    "alerts": {"adapter": "fake"},
    "platform": {"adapter": "fake"},
    "paging": {"adapter": "fake", "target": "app-oncall"},
    "tracker": {"adapter": "fake", "project": "acme/ops"},
    "tasks": {"default": {"taskConfig": "operate", "host": "local/read-only"}}
  }
}
```

| Field | Default | Meaning |
| --- | --- | --- |
| `scopes[]` | required | `name` (the service the platform reports) and its `objectives`, quoted in each sweep's brief. |
| `sweep.everyMs` | no sweep | How often a health sweep starts; at least 60000. |
| `alerts` | no alerts | `adapter`, optional `apiUrl` and `tokenEnv`, `pollMs` (default 60000, at least 10000). |
| `platform` | no release checks | `adapter`, optional `apiUrl` and `tokenEnv`, `pollMs` (default 300000, at least 60000). |
| `tracker` | none | Where a declared Finding is filed: `adapter`, `project`. |
| `paging` | none | Where a declared Page goes: `adapter`, `target`, `severities` (default `critical`, `high`). |
| `workspace` | none | The workspace URLs of the Tasks. |
| `tasks`, `settings`, `capacity`, `route` | as on a [WorkSource](work-source.md) | |
| `release.soakMs`, `release.rounds` | 1 hour, 3 | The soak window of a release check and its rounds. |

One of `sweep`, `alerts` and `platform` must be set, or nothing is watched (`InvalidSpec`).

- **Sweeps.** The first pass starts a `health-sweep` item, and `status.nextSweepAt` schedules
  the next one `sweep.everyMs` later through `notBefore`. A sweep that comes due while the last
  one still runs is skipped and counted.
- **Alerts.** Every `alerts.pollMs` (default one minute) it lists the firing alerts and starts
  one `alert` item per alert key. The key stays claimed while the alert fires; an alert that
  resolves and fires again starts a new item.
- **New versions.** Every `platform.pollMs` (default five minutes) it asks the platform which
  version of each scope runs where. The first answer is the baseline; each later change starts a
  `release` item with the old and new version and the release notes.
- An alert, version or sweep is claimed only when its item fits in the plan's 20 creates; the
  rest wait for the next pass, five seconds later. A claimed item never seen is created again.
- Findings go to `tracker`, Pages to `paging`, and `tasks`, `settings`, `capacity`, `route` and
  `release.soakMs`/`rounds` work as on a WorkSource.

## Status

| Field | Meaning |
| --- | --- |
| `phase` | Always `Watching`. |
| `observedGeneration` | The spec generation the last pass read. |
| `nextSweepAt`, `sweeps` | When the next sweep starts; how many `started`, were `seen` as items, and were `skipped`. |
| `alerts.<key>` | A firing alert: its `item`, `since`, and `seen` once the item exists. |
| `versions.<service>/<environment>` | The version last seen there. |
| `releases.<item>` | A new version whose item is not seen yet. |
| `polledAt` | When `alerts` and `versions` were last asked. |
| `conditions` | `NeedsAttention`: `AlertsUnknown` or `VersionsUnknown` when a port answers Unknown, `InvalidSpec`, `VerbRefused`, `StoreUnknown`. |

Code: `plugin/src/monitor-source.ts`. Tests: `plugin/test/monitor-source.test.ts`.

## Decisions

- **Sweeps are scheduled through `notBefore`**, because a plugin cannot create a CronTask.
- **Paging is a Page the plugin performs**, because a Fleet Question is posted once and never
  repeated, and does not page anyone.
- **Operate runs on a read-only place.** Every fix goes through remediate and publish, and
  every live write is a gate.
