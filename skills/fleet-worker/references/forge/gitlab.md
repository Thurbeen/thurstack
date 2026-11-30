# Forge: gitlab

The commands for a change on a host whose `[forge.hosts]` kind is `gitlab`, with the `glab` CLI
that entry names. `<iid>` is the merge request's number in its project. End every body with the
worker mark line.

| Step | Command |
| --- | --- |
| Open as a draft | `glab mr create --draft --title "<conventional title>" --description-file <file> --yes` |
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
