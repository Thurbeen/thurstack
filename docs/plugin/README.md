# The Fleet plugin

`plugin/` is one [Fleet plugin](https://thurbox.thurbeen.eu/fleet-plugins.html) with five kinds.
People apply the three sources; the plugin creates the rest, down to one Task per stage
([how a stage Task runs](../fleet.md)).

| Kind | Applied by | Creates |
| --- | --- | --- |
| [WorkSource](work-source.md) | a person | one WorkItem per ticket that matches its intake |
| [WorkItem](work-item.md) | the plugin | one Task per stage of its playbook, and a WorkItem per chained playbook |
| [MonitorSource](monitor-source.md) | a person | a WorkItem per health sweep, per firing alert and per new version |
| [ReviewSource](review-source.md) | a person | one Review per open change |
| [Review](review.md) | the plugin | one review Task, amended on each push |

A build Task labelled `thurstack.dev/review-source` hands its change to that ReviewSource under
`review.mode: task`. Every effect on a ticket or a pager goes through the WorkItem.

The plugin holds no state of its own: everything it knows is in the status of its objects.
`probes` and `reconcile` are pure; `observe` and `perform` are the only I/O, each through an
adapter behind a port.

## What needs a person

Every kind writes the condition `NeedsAttention` on every pass, so `fleet status <kind> <name>`
answers "does this need me". Its `reason` says what, and its `message` names the object or the
key.

| Reason | Kinds | Meaning |
| --- | --- | --- |
| `StoreUnknown` | all | An object the pass needs could not be read. The status keeps what it knew. |
| `VerbRefused` | all | The manager refused a create, patch, amend, append or delete of the last pass, a Task name already taken for instance. The message is the manager's error. |
| `InvalidSpec` | the three sources | The spec passes the schema but cannot work: a repository named twice, no playbook mapped, nothing to watch. |
| `WriteBackFailed` | WorkItem | A comment, a filed Finding or a Page did not land after three attempts, or its answer was lost. The message names the effect key under `status.effects`. |
| `TaskNeedsAttention`, `StageNotShipped`, `ResultNotShipped` | WorkItem, Review | A Task is stalled or asks for a person, or its last result is not `shipped`. |
| `EmptyListing`, `TooMany`, `AlertsUnknown`, `VersionsUnknown`, `PlaybookUnreadable` | one kind each | Named on that kind's page. |

## Spec, status and labels

Every kind page has a table of its spec and one of its status. A spec is what a person or the
plugin asked for; unknown fields are refused. A status is written only by the plugin, through
the manager, except three fields the manager keeps on every kind: `notBefore` (the next pass),
`effects` (each write's intent and receipt) and `host` (the last pass: its error, and the
result of each verb). [`schemas/`](../../schemas) holds one JSON Schema per kind, for an editor
or a check before `fleet apply`.

The plugin finds what it created by label, and sets every one of these itself:

| Label | On | Value |
| --- | --- | --- |
| `thurstack.dev/source` | a Review and its Task | its ReviewSource |
| `thurstack.dev/review` | a review Task | its Review |
| `thurstack.dev/review-source` | a build Task | the ReviewSource asked to review its change |
| `thurstack.dev/work-source`, `thurstack.dev/monitor-source` | a WorkItem and its Tasks | the source they count against for `capacity` |
| `thurstack.dev/workitem`, `thurstack.dev/stage`, `thurstack.dev/playbook` | a stage Task | its WorkItem, stage and playbook |
| `thurstack.dev/parent` | a chained WorkItem | the WorkItem that waits for it |
| `gateway.fleet.dev/route` | every Task | the source's `route` |

## Upgrading

Fleet checks a stored object against the manifest of the plugin that runs now, on every read.
An object the new schema refuses reads as `corrupt`: `fleet apply` cannot repair it, and no
object of its kind is reconciled until it is deleted. So:

- A release only loosens a schema: a new optional field, a wider enum. Phases are never
  removed or renamed.
- A change that cannot be made that way is a breaking change. Its release note lists the
  objects to delete before the upgrade and to apply again after it.
- Another plugin that serves a kind of the same name cannot stay registered beside this one:
  Fleet refuses to start. Delete its objects, remove its `[plugins]` entry, then register
  thurstack.
- A check a schema cannot make without stranding objects is made by the controller, which
  raises `InvalidSpec`.

`plugin/test/conformance.test.ts` holds a release to this: the files in `schemas/` must be what
the manifest answers, so a schema change shows in the diff, and the objects in
`plugin/test/stored/`, stored by earlier releases, must still pass.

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

[`fleet-plugin.toml`](../../fleet-plugin.toml) at the repository root is for the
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
| forge listing | Lists a repository's open changes: number, URL, head, base, draft, author, bot or deleted author, labels, requested reviewers, worker mark. Reads the login a token acts as, and a head commit's date. An answer is complete or Unknown. | `fake` (`changes.json`, `account.json` and `commits.json` in `THURSTACK_FAKE_FORGE_DIR`), `github`, `gitlab` (REST, with the token from `forge.tokenEnv`) |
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

- One test file per kind tests its `probes` and `reconcile` as pure functions; each kind's page
  names it.
- `plugin/test/conformance.test.ts` checks the plugin against Fleet's contract without Fleet:
  the manifest against the registration rules; each published schema; each stored object and
  each example of these pages against the schemas; and, for each stored object, live, deleting
  and new, a whole pass whose probes and plan must be ones Fleet's gate admits (the plan
  fields, the reserved status fields, the bounds on creates, effects and verbs, the status
  schema). `plugin/test/admission.ts` restates those rules from Fleet's gate, except the ones
  that need the store: a target's `uid`, who created a Task, and a created Task's own spec.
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
  It applies every example of these pages.
  Between passes it moves the recorded wait times back and marks fake sessions at rest, instead
  of waiting.
  CI runs it against the Fleet release pinned in `.github/workflows/ci.yml`.

Fleet has no conformance command for a plugin, as it has for a runtime and a gateway, so
`admission.ts` can drift from Fleet's gate; the end-to-end tests are what catch that.

Not covered: the `github` and `gitlab` adapters against the real forges, vendor adapters for
the other ports, and stage Tasks run by a real agent.
