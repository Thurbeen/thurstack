# Forge: gitlab

The commands for a change on a host whose `[forge.hosts]` kind is `gitlab`, with the `glab` CLI
that entry names. The fleet-worker, publish and review skills use them. `<iid>` is the merge
request's number in its project. In Fleet, end every body with the worker mark line.

| Step | Command |
| --- | --- |
| Open as a draft | `glab mr create --draft --title "<conventional title>" --description-file <file> --yes` |
| Attach an image to the description | add `--attach <image>` to `glab mr create` or `glab mr update`; `![alt](<image>)` in the description points at the upload |
| Edit the description | `glab mr update <iid> --description-file <file>` |
| Declare it | `fleet declare <task> --change-request <merge request url>` |
| Comment on the change | `glab mr note create <iid> --message "<text>"` |
| Reply in a discussion | `glab mr note create <iid> --reply <discussion id> --message "<text>"` |
| Mark ready | `glab mr update <iid> --ready` |
| Merge (`merge: auto`, or `ask` answered merge) | `glab mr merge <iid> --squash --sha <head.id> --auto-merge=false --yes` |

- The `<discussion id>` comes from `glab mr note list <iid> -F json`: each discussion's `id`,
  matched to the relayed note by its body, path and line.
- `--sha <head.id>` merges only the head the ChangeRequest reported with the passing pipeline.
- `--auto-merge=false` merges now, after the worker has seen the pipeline pass; without it the
  CLI sets the merge to happen later on its own.
- GitLab has no "changes requested" review state: required approvals show as
  `reviewDecision` `approved` once the approval rules are met, and `mergeable` stays false
  until then.

## Outside Fleet

Fleet's ChangeRequest mirrors these; read them only when no Task follows the change.

| Step | Command |
| --- | --- |
| State, head, draft, merge status | `glab mr view <iid> -F json` (`state`, `sha`, `draft`, `detailed_merge_status`) |
| Wait for the pipeline, one blocking call | `glab ci status --live --branch <branch>` |
| Notes on the change | `glab mr note list <iid> -F json` |
| Open threads | `glab mr note list <iid> --state unresolved -F json` |

## A posted review

| Step | Command |
| --- | --- |
| Summary, first pass | `glab mr note create <iid> --message "<text>"` |
| Summary, later pass (edit in place) | `glab mr note update <note id> <iid> --message "<text>"`; `<note id>` is the number after `#note_` in its URL |
| One thread per finding | `glab mr note create <iid> --file <path> --line <line> --message "<finding>"` |
| Approve, only under `review.approveAt` | `glab mr approve <iid> --sha <head>` |

`--line` must be a line the change touches on the new side; `--old-line` places a note on a
removed line.
