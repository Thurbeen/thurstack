# The Fleet plugin

`plugin/` is one [Fleet plugin](https://thurbox.thurbeen.eu/fleet-plugins.html) with five kinds.
People apply the three sources; the plugin creates the rest.

| Kind | Applied by | Creates |
| --- | --- | --- |
| [`WorkSource`](#worksource) | a person | one `WorkItem` per ticket that matches its intake |
| [`WorkItem`](#workitem) | the plugin | one Task per stage of its playbook, and a `WorkItem` per chained playbook |
| [`MonitorSource`](#monitorsource) | a person | a `WorkItem` per health sweep, per firing alert and per new version |
| [`ReviewSource`](#reviewsource) | a person | one `Review` per open change |
| [`Review`](#review) | the plugin | one review Task, amended on each push |

```mermaid
flowchart LR
  person([person]) -->|fleet apply| WS[WorkSource]
  person -->|fleet apply| MS[MonitorSource]
  person -->|fleet apply| RS[ReviewSource]
  WS -->|tracker: one per ticket| WI[WorkItem]
  MS -->|sweep timer, alerts, new versions| WI
  WI -->|one Task per stage| T[stage Task]
  WI -->|chained playbook| WI
  T -->|label review-source, declared change| RS
  RS -->|one per open change| R[Review]
  R -->|one Task, amended per push| RT[review Task]
  WI -->|effects: comments, tickets, pages| X[(tracker, paging)]
```

The plugin holds no state of its own: everything it knows is in the status of its objects.
`probes` and `reconcile` are pure; `observe` and `perform` are the only I/O, each through an
adapter behind a port.

## ReviewSource

Applied by a person. It finds the changes to review in two ways:

1. **Changes people opened.** Every `pollMs` it lists the open changes of each repository
   through the forge listing adapter, applies the filters, and creates one `Review` per change
   they admit. Filters decide only which changes get a Review; a Review then lives until its
   change merges or closes.
2. **Changes a build Task opened, under `review.mode: task`.** A build Task labelled
   `thurstack.dev/review-source: <source name>` asks this source for a review. As soon as that
   Task declares its change (`fleet declare --change-request`), the source creates the `Review`,
   without waiting for the build Task's result. While such a Task has not declared a change yet,
   the source looks again every 10 seconds.

A change whose description carries a worker mark (`<!-- fleet:worker <uid> -->`) comes from a
Task. Unless it reached the source through the label above, that Task reviews inline, so the
source skips it; `filters.workerChanges: true` reviews it anyway.

```json
{
  "apiVersion": "fleet/v1alpha1",
  "kind": "ReviewSource",
  "metadata": {"name": "app"},
  "spec": {
    "forge": {"listing": "github", "host": "github.com", "tokenEnv": "THURSTACK_FORGE_TOKEN"},
    "repositories": [{"project": "acme/app", "url": "https://github.com/acme/app.git"}],
    "filters": {"labels": {"exclude": ["no-review"]}},
    "review": {"engine": "thurview", "approveAt": 5},
    "taskConfig": "review",
    "capacity": {"maxActive": 3},
    "route": "eng"
  }
}
```

| Field | Default | Meaning |
| --- | --- | --- |
| `forge.listing` | required | The forge listing adapter: `github`, `gitlab` or `fake`. |
| `forge.host` | required | The forge's host; part of each Review's name. |
| `forge.apiUrl` | from the host | The API root, for a self-hosted forge. |
| `forge.tokenEnv` | none | The variable that holds the token, given to the plugin through `envFrom` or `passEnv`. |
| `repositories[]` | required, may be empty | `project` (`owner/name`), `url` (what the review Task clones), optional `targetBranches`. |
| `filters.drafts`, `filters.bots` | `false` | Review drafts, and changes bots opened. |
| `filters.workerChanges` | `false` | Review changes that carry a worker mark. |
| `filters.requestedReviewer` | none | Only changes that request this reviewer. |
| `filters.authors` | none | `exclude` these authors, or review `only` these. |
| `filters.labels` | none | `require` every label listed, `exclude` any label listed. |
| `review.post` | `true` | The `review.post` setting the review Task gets. `false` makes a report-only source. |
| `review.engine` | the skill decides | The `review.engine` setting: `thurview` or `generic`. Anything else is refused at apply. |
| `review.approveAt` | none | The `review.approveAt` setting, 1 to 5. Without it nothing is approved. |
| `taskConfig` | Fleet's default | The TaskConfig the review Tasks run with: harness, place, credentials. |
| `capacity.maxActive` | `3` | Review Tasks of this source running at once; the others wait with `dispatch: false`. |
| `route` | none | The Gateway route for the review Tasks' Questions (label `gateway.fleet.dev/route`). |
| `pollMs` | `300000` | How often each repository is listed; at least 60000. |

Status: `repositories` (when each was last listed, or why it could not be), `changes` (each
open change with its head, the filter that excluded it, and its Review), and the conditions
`Listed` and `NeedsAttention`.

## Review

Created by the plugin, one per open change, named `review-<project>-<number>-<hash of host and
project>`. Its spec is fixed (`immutableSpec`) and it holds a finalizer, so deleting it first
deletes its review Task.

- It creates one Task with the same name, `dispatch: false`, whose brief opens
  `Use the thurstack skill. Skill: review.` and carries `review.mode: task`, `review.post`,
  `review.engine` and `review.approveAt`. The Task declares the outputs `verdict`, `confidence`
  and `findings`. Only the change's URL and head go in the brief: the title and description are
  not quoted.
- It sets `dispatch: true` once fewer than `capacity.maxActive` of its source's review Tasks run,
  oldest first.
- When the change's head moves, it amends the Task with the new head, fenced with
  `ifGeneration` on the Task's generation, so a repeated pass amends once. The amendment's
  reason is `head <sha>`, which is how a later pass knows the head each generation reviewed.
- It records the latest result as `status.lastResult`, and the latest `shipped` one as
  `status.reviewed`: the head reviewed, the verdict and the confidence. The phase is `Reviewed`
  once the current head has a shipped result.
- It retires when the change merged or closed: its ChangeRequest says so, or a complete listing
  no longer has the change. It also retires when its source is gone. A person who deletes the
  review Task cancels the review of that head; the next push starts a new Task.

Phases: `Queued`, `Reviewing`, `Reviewed`, `Cancelled`, `Retiring`.

## WorkSource

Applied by a person. Every `pollMs` it lists the open tickets of a tracker project that carry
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
    "playbooks": {"default": "feature", "bug": "bugfix", "spike": "skill:figure-it-out"},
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
| `playbooks` | required | Ticket type to playbook, with `default` for the rest. `skill:<name>` runs that one skill in one Task (`skill:figure-it-out`). A ticket with no match is excluded. |
| `tasks.<stage>`, `tasks.default` | Fleet's default | `taskConfig` and `host` (the place) of the stage Tasks. |
| `settings` | none | The settings every brief carries: `approval`, `merge`, `gates`, `stages`, `review` (`mode`, `post`, `engine`, `approveAt`, `source`), `learn`, `facts`, `gate`. See [settings](../skills/thurstack/references/settings.md). `review.mode: task` needs `review.source`. |
| `ready.policy` | Fleet's `[forge]` default | The ready policy set on each stage Task's `spec.forge.draft.policy`; `null` turns mark-ready off. |
| `release.platform` | none | The platform adapter that says where a merged change runs. Without it the release check starts at the merge. |
| `release.environments` | any one | The environments the change must reach before the check starts. |
| `release.soakMs`, `release.rounds` | 1 hour, 3 | The soak window and how many check rounds fill it. |
| `release.pollMs` | `300000` | How often the platform is asked while the change rolls out. |
| `paging` | none | `adapter`, `target`, `severities` (default `critical`, `high`): where a declared Page goes. |
| `capacity.maxActive` | `3` | Stage Tasks of this source running at once; the others wait with `dispatch: false`. |
| `route` | none | The Gateway route for the stage Tasks' Questions (label `gateway.fleet.dev/route`). |
| `pollMs` | `300000` | How often the tracker is listed; at least 60000. |

Status: `tickets` (each with its type, its `WorkItem` or the filter that excluded it),
`listedAt`, and the condition `Listed`.

## WorkItem

Created by a source, or by another `WorkItem` for a chained playbook. Its spec is fixed
(`immutableSpec`) and it holds a finalizer.

```mermaid
flowchart TD
  P[observe: read the playbook's frontmatter<br/>from the pinned checkout] --> F[freeze it in status]
  F --> S{next step}
  S -->|task stage + its inline stages| T[create the stage Task, dispatch false]
  T -->|capacity| D[patch dispatch true]
  D --> Q{result for the current generation}
  Q -->|shipped| O[record the outputs, quote them in the next brief]
  O --> S
  Q -->|stuck, failed| B[Blocked]
  Q -->|not-applicable| E[Ended, or skipped when the stage has a condition]
  S -->|playbook: stage| C[child WorkItem, wait for Done]
  C --> S
  S -->|none left| Done[Done: retire the stage Tasks]
```

- **The playbook.** The first pass reads the playbook's frontmatter through an `observe` probe,
  from the `skills/` folder of the checkout the plugin runs from (or `THURSTACK_SKILLS_DIR`), and
  freezes it in `status.playbook` with each stage's mode resolved against the settings. A
  running item never sees a later edit of the playbook or the settings.
- **Steps.** A `task` stage starts a Task; the `inline` stages after it run in the same Task;
  `off` stages are skipped; the first stage always gets a Task. A `then:` skill stays in its
  stage's Task. A `playbook:` stage creates a child `WorkItem`, `<item>-<stage>`, with the
  change and every output so far, and the parent waits for it. Chains stop at depth 4.
- **Stage Tasks.** Each is named `<item>-<stage>`, labelled `thurstack.dev/workitem`,
  `thurstack.dev/stage`, `thurstack.dev/playbook` and the source's label, created with
  `dispatch: false` and patched to `true` once the source has capacity, oldest first. The brief
  opens `Use the thurstack skill. Playbook: <name>. Stage: <id>.`, lists the stages it runs and
  their conditions, carries the settings, and quotes the ticket and every earlier output as data.
  Its `spec.outputs` are the outputs of its stages; an inline stage with a condition has none
  required.
- **Advancing.** Only a `shipped` result for the Task's current generation moves the item on.
  `stuck` and `failed` leave it `Blocked` until a person amends the Task and a later result
  ships. `not-applicable` skips a stage that has a condition and ends the item otherwise.
- **Conditions.** A chained stage's `when:` written as `<output> is [not] <value>` (or
  `is [not] empty`) is decided by the plugin from the outputs so far, so `release` starts
  `bugfix` only on a degraded verdict. Any other wording is left to the stage's own Task.
- **Review.** Under `review.mode: task`, the review stage gets no Task: the build Task carries
  `thurstack.dev/review-source: <settings.review.source>`, and that ReviewSource starts the
  review as soon as the build declares its change. `inline` keeps review in the build Task.
- **Gates.** The worker declares a gate as a Question. The stage Tasks carry the Question route,
  so the Gateway posts it; with a ticket, the plugin also posts it on the ticket and appends the
  first reply written after it to the Task's inbox as the answer (`answers: [<id>]`); one
  reply answers one Question, oldest Question first.
- **Write-back.** On a ticket, the plugin keeps one comment up to date with the stage states,
  the change and every declared Decision and Ruling, edited in place. A declared Finding is
  filed as a new ticket when the source has a tracker; a Page goes to the paging adapter when
  its severity is in `paging.severities`. Each write is an effect whose key names the Task and
  the declaration, so it runs once.
- **Release.** A `release` item that follows a change waits for its ChangeRequest to merge
  (`Merging`), then asks the platform where the change runs and checks again every
  `release.pollMs` (`Rollout`) until it reaches the environments. Then it creates the check
  Task. Each healthy round is followed, `soakMs / (rounds - 1)` later, by an amendment of the
  same Task (`reason: round <n>`, fenced with `ifGeneration`), never by a sleeping worker. A
  verdict other than healthy, or the last round, moves on: `bugfix` on degraded, `incident` on
  broken. A closed change ends the item.
- **Lost creates.** A Task or child recorded but never seen is created again under the same
  name; only one that was seen and then disappeared ends the item.
- **Finishing.** `Done` and `Ended` delete the stage Tasks. A person who deletes a stage Task
  ends the item. A WorkSource item stays until its
  ticket leaves the intake; deleting it posts a last comment on the ticket. A MonitorSource item
  deletes itself a day after it ends. An item whose source is gone deletes itself.

Phases: `Reading`, `Queued`, `Running`, `Asking`, `Blocked`, `Waiting`, `Merging`, `Rollout`,
`Soaking`, `Done`, `Ended`. Conditions: `Done`, `NeedsAttention` (a stage that did not ship, a
Task that needs a person, an unreadable playbook), `WaitingOnPerson` (an open Question and where
it waits).

## MonitorSource

Applied by a person for a read-only place.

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

Status: `nextSweepAt`, `sweeps` (`started`, `skipped`), `alerts` (each firing key and its item),
`versions`, `polledAt`, and `NeedsAttention` when the alert source or the platform is Unknown.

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

## Registration

The plugin runs from a checkout with Node 22.20 or later; it needs no build and no package.

```sh
git clone https://github.com/Thurbeen/thurstack /opt/fleet-plugins/thurstack
```

```toml
[plugins.thurstack]
program = "/usr/local/bin/node"
args = ["/opt/fleet-plugins/thurstack/plugin/src/plugin.ts"]
cwd = "/opt/fleet-plugins/thurstack"
tasks = "own"
envFrom = [{ name = "thurstack-adapters" }]
```

`program` is the absolute path of `node` on the manager. `tasks = "own"` is enough: the plugin
only patches, amends, appends to and deletes the Tasks it created, and only reads the others.
The `thurstack-adapters` EnvProvider holds the tokens the adapters name in `tokenEnv`; only the
`observe` and `perform` calls receive them. Check the registration with `fleet list plugins
--json`.

[`fleet-plugin.toml`](../fleet-plugin.toml) at the repository root is for the
[plugin gallery](https://thurbox.thurbeen.eu/fleet-plugins.html); Fleet does not read it.

## Ports and adapters

```text
plugin/src/
  plugin.ts            the protocol: one call per process, JSON on stdin and stdout
  manifest.ts          the kinds and their JSON Schemas
  work-source.ts       WorkSource probes and reconcile (pure)
  work-item.ts         WorkItem probes and reconcile (pure), with playbook.ts, work-brief.ts,
                       write-back.ts and item-source.ts
  monitor-source.ts    MonitorSource probes and reconcile (pure)
  review-source.ts     ReviewSource probes and reconcile (pure)
  review.ts            Review probes and reconcile (pure)
  observe.ts           reads: routes a probe to its adapter, or reads a playbook file
  perform.ts           writes: routes an effect to its adapter
  frontmatter.ts       the YAML subset playbook frontmatter uses, so the plugin needs no package
  ports/               forge-listing, review-engine, tracker, platform, alerts, paging
  adapters/            fake.ts, fake-forge.ts, github.ts, gitlab.ts, and the engine catalogue
```

| Port | What it does | Adapters |
| --- | --- | --- |
| forge listing | Lists a repository's open changes: number, URL, head, base, draft, author, labels, requested reviewers, worker mark. An answer is complete or Unknown. | `fake` (a JSON file), `github`, `gitlab` (REST, with the token from `forge.tokenEnv`) |
| review engine | The engines a `review.engine` setting may name; the review skill drives them. | `generic`, `thurview` |
| tracker | Lists a project's open tickets by label; reads a ticket's comments; comments, or edits its own marked comment; files a ticket. | `fake` |
| platform | Says where a change runs (environment and version); lists the version of each scope in each environment. | `fake` |
| alerts | Lists the firing alerts: key, title, severity, text. | `fake` |
| paging | Pages a target with a severity, a title and a text. | `fake` |

The `fake` adapters read and write JSON files in `THURSTACK_FAKE_DIR` (`tracker.json`,
`platform.json`, `alerts.json`, `pages.json`). The tracker, platform, alerts and paging ports
have no vendor adapter yet. Every comment the plugin writes ends with a
`<!-- thurstack:<id> -->` mark, which is how it tells its own comments from a person's.

Vendor names appear only under `plugin/src/adapters/`; the static checker enforces it. Every
post on the forge is a Task's; the plugin writes only to the tracker and the paging target.

## Tests

```sh
pnpm test                               # unit tests on fakes; end-to-end skipped
FLEET_BIN=$(command -v fleet) pnpm test # also the end-to-end tests
```

- `plugin/test/work-source.test.ts`, `work-item.test.ts`, `monitor-source.test.ts`,
  `review-source.test.ts` and `review.test.ts` test `probes` and `reconcile` as pure functions;
  `playbook.test.ts` the steps a playbook freezes into; `frontmatter.test.ts` reads every
  playbook as the YAML parser does.
- `plugin/test/ports.test.ts` runs the fake tracker, platform, alerts and paging adapters
  through `observe` and `perform`.
- `plugin/test/observe.test.ts` runs each listing adapter: the fake against a directory, the
  `github` and `gitlab` adapters against a local HTTP server.
- `plugin/test/e2e.test.ts` registers the plugin with the real `fleet` binary, its fake runtime
  and its fake forge, in a throwaway store. It follows a change a person opened from listing to
  review Task, dispatch, result, a push and the amendment, then retirement; and a build Task
  whose declared change starts a review before the build has a result. It takes one ticket
  through `feature` on the fake tracker, forge, runtime and platform: refine with a gate
  Question answered on the ticket, build with inline review and a declared change, the merge,
  the rollout, and a release check over two rounds, to `Done` with the ticket comment written.
  It schedules a health sweep, turns one alert into one alert Task, and pages a declared Page.
  Between passes it moves the recorded wait times back and marks fake sessions at rest, instead
  of waiting.
  CI runs it against the Fleet release pinned in `.github/workflows/ci.yml`.

Not covered: the `github` and `gitlab` adapters against the real forges, vendor adapters for
the other ports, and stage Tasks run by a real agent.
