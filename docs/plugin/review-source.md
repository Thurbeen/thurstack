# ReviewSource

Finds the open changes to review and creates one [Review](review.md) per change. Applied by a
person. It finds the changes to review in two ways:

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
| `forge.tokenEnv` | none | The variable that holds the token, given to the plugin through `envFrom` or `passEnv`. The token leaves only over https, or over http to this machine (`localhost`, `127.0.0.1`, `[::1]`), and only to the origin of the first page; anything else is an Unknown listing with the reason `Refused`. |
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

## Status

| Field | Meaning |
| --- | --- |
| `phase` | Always `Listing`. |
| `observedGeneration` | The spec generation the last pass read. |
| `repositories.<project>` | `listedAt`, the last complete listing; `unknown` (`why`, `at`) when the last try failed. |
| `changes.<project>#<number>` | An open change: `project`, `number`, `url`, `head`, `base`, the filter that `excluded` it, and its `review`. The first 200. |
| `conditions` | `Listed` (every repository has a complete listing) and `NeedsAttention` (`TooMany` past 200 open changes, `InvalidSpec`, `VerbRefused`, `StoreUnknown`). |

A repository named twice in `repositories` is listed once, with the first entry's settings, and
raises `InvalidSpec`.

Code: `plugin/src/review-source.ts`, with `filters.ts`. Tests:
`plugin/test/review-source.test.ts`, and `plugin/test/observe.test.ts` for the listing adapters.

## Decisions

- **Worker changes are skipped by default.** A Task reviews its own change inline before it
  leaves draft, so a second review of the same change would only repeat it.
