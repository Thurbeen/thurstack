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
    "review": {"approveAt": 5},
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
| `forge.login` | read with the token | The login the token acts as, for `filters.ownChanges`. Give it for a token that cannot read its own login, such as a forge app's installation token; the plugin then never reads it. |
| `forge.tokenEnv` | none | The variable that holds the token, given to the plugin through `envFrom` or `passEnv`. The token leaves only over https, or over http to this machine (`localhost`, `127.0.0.1`, `[::1]`), and only to the origin of the first page; anything else is an Unknown listing with the reason `Refused`. |
| `repositories[]` | required, may be empty | `project` (`owner/name`), `url` (what the review Task clones), optional `targetBranches`. |
| `filters.drafts`, `filters.bots` | `false` | Review drafts, and changes bots opened. |
| `filters.workerChanges` | `false` | Review changes that carry a worker mark. |
| `filters.ownChanges` | `true` | `false` skips the changes the token's account opened. The login is `forge.login`, or read with the token at most once a day; while it is Unknown, no new change is admitted. Case and a final `[bot]` are ignored. Without a token and a `forge.login` there is no account, and nothing is skipped. |
| `filters.deletedAuthors` | `true` | `false` skips the changes whose author's account was deleted. |
| `filters.staleAfterDays` | none | Skip a change whose head commit is older than this, 1 to 365. The commit date is read once per new head, and a change whose date is Unknown is not admitted. The head commit counts, not the change's last update, which every review comment moves. |
| `filters.requestedReviewer` | none | Only changes that request this reviewer. |
| `filters.authors` | none | `exclude` these authors, or review `only` these. |
| `filters.labels` | none | `require` every label listed, `exclude` any label listed. |
| `review.post` | `true` | The `review.post` setting the review Task gets. `false` makes a report-only source. |
| `review.engine` | none | `generic` puts `review.engine: generic` in the brief, so the review runs the review skill's own steps and no other review tool. Any other value is ignored, and the review skill picks its engine. |
| `review.approveAt` | none | The `review.approveAt` setting, 1 to 5. Without it nothing is approved. |
| `review.guidance` | none | Text the brief ends with, under "Repository guidance from the operator", at most 4000 characters. |
| `taskConfig` | Fleet's default | The TaskConfig the review Tasks run with: harness, place, credentials. |
| `capacity.maxActive` | `3` | Review Tasks of this source running at once; the others wait with `dispatch: false`. |
| `dispatch.by` | `policy` | `policy` dispatches under `capacity.maxActive`. `person` leaves every review Task waiting until a person dispatches it ([below](#dispatching-by-hand)). |
| `suspend` | `false` | `true` lists nothing and creates nothing. Reviews create, amend and dispatch nothing, and still record results. Running Tasks continue. A Review of a listed change sees its change close only once the source lists again; a build's Review still retires through its ChangeRequest. |
| `route` | none | The Gateway route for the review Tasks' Questions (label `gateway.fleet.dev/route`). |
| `pollMs` | `300000` | How often each repository is listed; at least 60000. |

## Status

| Field | Meaning |
| --- | --- |
| `phase` | `Listing`, or `Suspended`. |
| `observedGeneration` | The spec generation the last pass read. |
| `account` | The login `filters.ownChanges` compares with: `forge.login`, or the one read, with `checkedAt`. When the read fails, `unknown` holds why and when, and the plugin asks again after `pollMs`. |
| `repositories.<project>` | `listedAt`, the last complete listing, and `open`, the changes it held; `unknown` (`why`, `at`) when the last try failed. |
| `changes.<project>#<number>` | An open change: `project`, `number`, `url`, `head`, `base`, `headAt` once known, the filter that `excluded` it, its `review`, and `elsewhere` when another source's Review has it. Past 200, the changes the filters admit that have no Review yet are kept first. |
| `headDates.<project>#<number>` | The head commit's date read for `filters.staleAfterDays`: `head` and `at`, kept for up to 1000 changes, so a date is read once per head. |
| `conditions` | `Listed` (every repository has a complete listing), `Overlap` (a change already has a Review another source created; it is reviewed once, under that source's settings. Before it creates a Review, the source reads that name on the next pass, 5 seconds later, for up to 100 changes the filters admit, never a draft or an excluded change, and creates up to 20 a pass) and `NeedsAttention` (`TooMany` past 200 open changes, `AccountUnknown` when the token's login cannot be read, `InvalidSpec`, `VerbRefused`, `StoreUnknown`). |

The filter that excluded a change is one of `draft`, `bot`, `deleted`, `worker`, `account` (the
login is Unknown), `own`, `head-date` (the head's date is Unknown), `stale`, `author`, `label`,
`branch` and `reviewer`, checked in that order.

A repository named twice in `repositories` is listed once, with the first entry's settings, and
raises `InvalidSpec`.

Code: `plugin/src/review-source.ts`, with `filters.ts`. Tests:
`plugin/test/review-source.test.ts`, and `plugin/test/observe.test.ts` for the listing adapters.

## Dispatching by hand

Under `dispatch.by: person`, the Review stays `Queued` and names its Task in `status.task`.
Fleet has no verb that sets only `dispatch`, so a person applies the Task again with
`dispatch: true`, without the `fleet.dev/plugin` label, which `apply` refuses and the store
keeps:

```sh
fleet get task <name> \
  | jq '{apiVersion, kind,
         metadata: {name: .metadata.name, labels: (.metadata.labels | del(.["fleet.dev/plugin"]))},
         spec: (.spec + {dispatch: true})}' \
  | fleet apply -f -
```

## A forge app as the reviewer

A forge app's installation token cannot read its own login, and it expires after an hour.

- Set `forge.login` to the app's login, for example `review-app[bot]`.
- Give the plugin the token through an EnvProvider `command` source that prints a fresh token.
  Fleet resolves `envFrom` for each pass; a token in a file expires.
- A review Task's environment is resolved once, at launch, and the Task lives until its change
  merges or closes. Its forge CLI must get a fresh token for each call, through a wrapper earlier
  on the session's `PATH`.

## Coming from fleet-reviewer

thurstack replaces [fleet-reviewer](https://github.com/Thurbeen/fleet-reviewer). The two plugins
serve kinds of the same names, so they cannot be registered together: delete every fleet-reviewer
`ReviewSource`, wait until `fleet list review` is empty, remove `[plugins.fleet-reviewer]`, then
[register thurstack](README.md#registration) and apply each source again with these fields:

| fleet-reviewer | thurstack |
| --- | --- |
| `forge.kind` | `forge.listing` |
| `forge.host`, `forge.apiUrl`, `forge.tokenEnv`, `forge.login` | the same |
| `repositories[]` | the same; `url` is required |
| `filters.drafts`, `filters.bots`, `filters.requestedReviewer`, `filters.staleAfterDays` | the same; set `staleAfterDays: 14` to keep the old default |
| `filters.ownChanges`, `filters.deletedAuthors` | the same; set both to `false` to keep the old default |
| `filters.excludeAuthors`, `filters.onlyAuthors` | `filters.authors.exclude`, `filters.authors.only` |
| `filters.requireLabels`, `filters.excludeLabels` | `filters.labels.require`, `filters.labels.exclude`; set `exclude: ["review:stop"]` to keep the old default |
| `review.taskConfig` | `taskConfig` |
| `review.template` | dropped: every review Task runs the thurstack review skill |
| `review.output` | `review.post`: `post` is `true`, `report` is `false` |
| `review.approveAt`, `review.guidance` | the same |
| `dispatch.by` | the same |
| `dispatch.maxActive` | `capacity.maxActive`; set `5` to keep the old default |
| `suspend`, `pollMs` | the same |

These behave differently, by thurstack's own design:

- The review Task runs the thurstack review skill and records
  `verdict`, `confidence` and `findings`. Its brief does not quote the change's title or author.
- A filter decides only whether a change gets a Review. A Review that exists runs until its change
  merges or closes; a label added later does not stop it. A person stops one by deleting its Task.
- A Review retires as soon as its change merges or closes; it is not kept for
  `retention.reviewMs`.
- A Review is named `review-<project>-<number>-<hash>` and labelled `thurstack.dev/source`.

These are not carried over: `forge.maxCallsPerMinute` (an Unknown listing is retried after
`pollMs`), `review.page`, and `retention.reviewMs`.

## Decisions

- **New filters keep the earlier behaviour by default.** `ownChanges` and `deletedAuthors` admit,
  and `staleAfterDays` is off, so an upgrade changes no source's reviews.
- **Worker changes are skipped by default.** A Task reviews its own change inline before it
  leaves draft, so a second review of the same change would only repeat it.
