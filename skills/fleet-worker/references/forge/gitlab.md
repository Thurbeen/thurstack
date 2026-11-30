# Forge: gitlab

The commands for a change on a host whose `[forge.hosts]` kind is `gitlab`, with the `glab` CLI
that entry names. The fleet-worker, publish and review skills use them. `<iid>` is the merge
request's number in its project. In Fleet, end every body with the worker mark line.

| Step | Command |
| --- | --- |
| Open as a draft | `glab mr create --draft --title "<conventional title>" --description-file <file> --yes` |
| Attach an image to the description | `glab mr update <iid> --attach <image>` appends the upload's link at the end; read it back from `glab mr view <iid> -F json`, move it to the top of the description file, then edit the description |
| Edit the description | `glab mr update <iid> --description-file <file>` |
| Declare it | `fleet declare <task> --change-request <merge request url>` |
| Comment on the change | `glab mr note create <iid> --resolvable=false --message "<text>"` |
| Reply in a discussion | `glab mr note create <iid> --reply <discussion id> --message "<text>"` |
| Mark ready | `glab mr update <iid> --ready` |
| Merge (`direct`, or `ask` answered merge) | `glab mr merge <iid> <method flag> --sha <head.id> --auto-merge=false --yes` |
| Auto-merge (`auto-merge`), and a merge train (`queue`) | `glab mr merge <iid> <method flag> --sha <head.id> --auto-merge --yes` |
| Turn auto-merge off | `glab api -X POST projects/:id/merge_requests/<iid>/cancel_merge_when_pipeline_succeeds` |
| Checks of the head | `glab api projects/:id/merge_requests/<iid>/pipelines`, then `glab api projects/:id/pipelines/<id>/jobs` |

- `<method flag>` is `--squash` for `squash`, `--rebase` for `rebase`, and nothing for `merge`.
- The `<discussion id>` comes from `glab mr note list <iid> -F json`: each discussion's `id`,
  matched to the relayed note by its body, path and line.
- `--sha <head.id>` merges only the head the ChangeRequest reported with the passing pipeline.
- `--auto-merge=false` merges now, after the worker has seen the pipeline pass. `--auto-merge`
  leaves the merge to the forge once the pipeline passes, and adds the change to the merge
  train where the project has one: use it only under `auto-merge` or `queue`.
- GitLab has no administrator merge past a pipeline that must succeed: the merge reference's
  administrator exception does not apply here, and a blocked pipeline leaves the merge to a
  person.
- GitLab has no "changes requested" review state: required approvals show as
  `reviewDecision` `approved` once the approval rules are met, and `mergeable` stays false
  until then.

## Allowed merge methods

`glab api projects/:id` gives `merge_method` and `squash_option`:

| Project setting | Methods allowed |
| --- | --- |
| `merge_method: merge` | `merge`, and `rebase` (the branch is rebased, then merged with a merge commit) |
| `merge_method: rebase_merge` | `merge` and `rebase`, once the branch is rebased on the base |
| `merge_method: ff` | `rebase` only: the base fast-forwards to the rebased branch |
| `squash_option: never` | removes `squash` |
| `squash_option: always` | `squash` only |
| `squash_option: default_on`, `default_off` | adds `squash` |

`merge_trains_enabled: true` means `queue` uses the merge train.

## Outside Fleet

Fleet's ChangeRequest mirrors these; read them only when no Task follows the change.

| Step | Command |
| --- | --- |
| State, head, draft, merge status | `glab mr view <iid> -F json` (`state`, `sha`, `draft`, `detailed_merge_status`) |
| Wait for the pipeline, one blocking call | `glab ci status --live --branch <branch>`; a project whose pipelines run only for merge requests shows none there, so read `head_pipeline` in `glab mr view <iid> -F json` instead |
| Notes on the change | `glab mr note list <iid> -F json` |
| Open threads | `glab mr note list <iid> --state unresolved -F json` |

## A posted review

| Step | Command |
| --- | --- |
| Summary, first pass | `glab mr note create <iid> --resolvable=false --message "<text>"` |
| Summary, later pass (edit in place) | `glab mr note update <note id> <iid> --message "<text>"`; `<note id>` is the number after `#note_` in its URL |
| One thread per finding | `glab mr note create <iid> --file <path> --line <line> --message "<finding>"` |
| Resolve the review's own thread after its `fixed` reply | `glab mr note resolve <discussion id> <iid>` |
| Approve the reviewed head, only under `review.approveAt` | `glab mr approve <iid> --sha <head>` |

`--line` must be a line the change touches on the new side; `--old-line` places a note on a
removed line.
