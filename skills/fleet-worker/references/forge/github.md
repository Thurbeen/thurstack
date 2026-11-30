# Forge: github

The commands for a change on a host whose `[forge.hosts]` kind is `github`, with the `gh` CLI
that entry names. `<n>` is the pull request number. End every body with the worker mark line.

| Step | Command |
| --- | --- |
| Open as a draft | `gh pr create --draft --title "<conventional title>" --body-file <file>` |
| Declare it | `fleet declare <task> --change-request <pull request url>` |
| Comment on the change | `gh pr comment <n> --body-file <file>` |
| Reply in a review thread | `gh api repos/{owner}/{repo}/pulls/<n>/comments/<comment id>/replies -F body=@<file>` |
| Mark ready | `gh pr ready <n>` |
| Merge (`merge: auto`, or `ask` answered merge) | `gh pr merge <n> --squash --match-head-commit <head.id>` |

- The `<comment id>` of an inline note is the number after `#discussion_r` in the note's URL,
  which the relay quotes. `{owner}` and `{repo}` are filled in by `gh` from the current
  repository.
- `<head.id>` is the head the ChangeRequest reported with the passing checks, so a push after
  the check cannot be merged unchecked.
- Never pass `--admin`: it bypasses the repository's rules. Never pass `--auto` either: on a
  branch whose checks have not passed it queues the merge instead of waiting for them, and the
  worker waits for them in the inbox.
- On a branch with a merge queue, `gh pr merge` adds the change to the queue; the merge is done
  when the ChangeRequest's `state` is `merged`.
