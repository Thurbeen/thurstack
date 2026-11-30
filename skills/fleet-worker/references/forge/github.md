# Forge: github

The commands for a change on a host whose `[forge.hosts]` kind is `github`, with the `gh` CLI
that entry names. The fleet-worker, publish and review skills use them. `<n>` is the pull
request number. In Fleet, end every body with the worker mark line.

| Step | Command |
| --- | --- |
| Open as a draft | `gh pr create --draft --title "<conventional title>" --body-file <file>` |
| Attach an image to the description | add `--attach <image>` to `gh pr create` or `gh pr edit`; `![alt](<image>)` in the body points at the upload |
| Edit the description | `gh pr edit <n> --body-file <file>` |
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

## Outside Fleet

Fleet's ChangeRequest mirrors these; read them only when no Task follows the change.

| Step | Command |
| --- | --- |
| State, head, review decision, mergeable | `gh pr view <n> --json state,isDraft,headRefOid,reviewDecision,mergeable` |
| Wait for the checks, one blocking call | `gh pr checks <n> --watch` |
| Notes on the change | `gh pr view <n> --comments` |
| Open review threads | the query below |

```sh
gh api graphql -F owner='{owner}' -F repo='{repo}' -F n=<n> -f query='
  query($owner: String!, $repo: String!, $n: Int!) {
    repository(owner: $owner, name: $repo) { pullRequest(number: $n) {
      reviewThreads(first: 100) { nodes { id isResolved path line
        comments(first: 50) { nodes { databaseId author { login } body url } } } } } } }'
```

## A posted review

| Step | Command |
| --- | --- |
| Summary, first pass | `gh pr comment <n> --body-file <file>` |
| Summary, later pass (edit in place) | `gh api -X PATCH repos/{owner}/{repo}/issues/comments/<id> -F body=@<file>`; `<id>` is the number after `#issuecomment-` in its URL |
| One thread per finding | `gh api repos/{owner}/{repo}/pulls/<n>/reviews --input <file>`, the file below |
| Resolve the review's own thread after its `fixed` reply | `gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: "<thread id>"}) { thread { isResolved } } }'`; `<thread id>` is the thread's `id` in the open threads query |
| Approve the reviewed head, only under `review.approveAt` | `gh api repos/{owner}/{repo}/pulls/<n>/reviews -f commit_id=<head> -f event=APPROVE -F body=@<file>` |

```json
{"commit_id": "<head>", "event": "COMMENT", "body": "",
 "comments": [{"path": "src/a.ts", "line": 42, "side": "RIGHT", "body": "<finding>"}]}
```

`line` must be a line the change touches on the new side; the forge refuses any other.
