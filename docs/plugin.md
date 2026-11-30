# The Fleet plugin

`plugin/` is one [Fleet plugin](https://thurbox.thurbeen.eu/fleet-plugins.html) that turns open
changes into review Tasks. It has two kinds today: `ReviewSource`, which a person applies, and
`Review`, which the plugin creates. The pipeline and monitor kinds land later.

```mermaid
flowchart LR
  person([person]) -->|fleet apply| RS[ReviewSource]
  RS -->|forge listing, one probe per repository| L[(open changes)]
  B[build Task<br/>label thurstack.dev/review-source] -->|fleet declare --change-request| CR[ChangeRequest]
  RS -->|reads| B
  RS -->|reads| CR
  RS -->|one per open change| R[Review]
  R -->|creates, dispatch false| T[review Task<br/>Skill: review, task mode]
  R -->|patch dispatch under capacity| T
  R -->|amend per push, ifGeneration| T
  T -->|result: verdict, confidence| R
```

The plugin holds no state of its own: everything it knows is in the status of its objects.
`probes` and `reconcile` are pure; only `observe` reaches a forge, through an adapter.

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
only patches, amends and deletes the review Tasks it created, and only reads build Tasks. The
`thurstack-adapters` EnvProvider holds the forge token named by `forge.tokenEnv`; only the
`observe` call receives it. Check the registration with `fleet list plugins --json`.

[`fleet-plugin.toml`](../fleet-plugin.toml) at the repository root is for the
[plugin gallery](https://thurbox.thurbeen.eu/fleet-plugins.html); Fleet does not read it.

## Ports and adapters

```text
plugin/src/
  plugin.ts            the protocol: one call per process, JSON on stdin and stdout
  manifest.ts          the kinds and their JSON Schemas
  review-source.ts     ReviewSource probes and reconcile (pure)
  review.ts            Review probes and reconcile (pure)
  observe.ts           the only I/O: routes a probe to its adapter
  ports/               forge-listing.ts, review-engine.ts
  adapters/            fake-forge.ts, github.ts, gitlab.ts, and the engine catalogue
```

| Port | What it does | Adapters |
| --- | --- | --- |
| forge listing | Lists a repository's open changes: number, URL, head, base, draft, author, labels, requested reviewers, worker mark. An answer is complete or Unknown. | `fake` (a JSON file), `github`, `gitlab` (REST, with the token from `forge.tokenEnv`) |
| review engine | The engines a `review.engine` setting may name; the review skill drives them. | `generic`, `thurview` |

Vendor names appear only under `plugin/src/adapters/`; the static checker enforces it. The
plugin plans no effects: every post on the forge is the review Task's.

## Tests

```sh
pnpm test                               # unit tests on fakes; end-to-end skipped
FLEET_BIN=$(command -v fleet) pnpm test # also the end-to-end tests
```

- `plugin/test/review-source.test.ts` and `review.test.ts` test `probes` and `reconcile` as pure
  functions.
- `plugin/test/observe.test.ts` runs each listing adapter: the fake against a directory, the
  `github` and `gitlab` adapters against a local HTTP server.
- `plugin/test/e2e.test.ts` registers the plugin with the real `fleet` binary, its fake runtime
  and its fake forge, in a throwaway store. It follows a change a person opened from listing to
  review Task, dispatch, result, a push and the amendment, then retirement; and a build Task
  whose declared change starts a review before the build has a result. Between passes it moves
  the recorded wait times back and marks fake sessions at rest, instead of waiting.
  CI runs it against the Fleet release pinned in `.github/workflows/ci.yml`.

Not covered: the `github` and `gitlab` adapters against the real forges, and a review Task run
by a real agent.
