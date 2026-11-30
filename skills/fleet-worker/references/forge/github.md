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
| Merge (`direct`, or `ask` answered merge) | `gh pr merge <n> --<method> --match-head-commit <head.id>` |
| Auto-merge (`auto-merge`) | `gh pr merge <n> --auto --<method> --match-head-commit <head.id>` |
| Turn auto-merge off | `gh pr merge <n> --disable-auto` |
| Join the merge queue (`queue`) | `gh pr merge <n> --match-head-commit <head.id>` |
| Checks of the head | `gh pr checks <n> --json name,state,bucket,description,link` |
| Administrator merge (`merge.admin` only) | `gh pr merge <n> --<method> --admin --match-head-commit <head.id>` |

- `<method>` is `squash`, `rebase` or `merge`, from the merge reference's Method steps.
- The `<comment id>` of an inline note is the number after `#discussion_r` in the note's URL,
  which the relay quotes. `{owner}` and `{repo}` are filled in by `gh` from the current
  repository.
- `<head.id>` is the head the ChangeRequest reported with the passing checks, so a push after
  the check cannot be merged unchecked.
- `--auto` only under `auto-merge`: it hands the merge to the forge once the required checks
  pass, so set it only once every other gate holds. On a base with a merge queue, `gh pr merge`
  adds the change to the queue instead of merging; the merge is done when the ChangeRequest's
  `state` is `merged`.
- `--admin` goes past the branch's rules. Pass it only under the merge reference's
  administrator exception, every condition met and its Decision declared. A required check
  that never ran shows `state` `STARTUP_FAILURE`, or a `description` naming the billing or
  spending limit; `FAILURE` is a check that ran and failed, which the exception never covers.

## Allowed merge methods

```sh
gh api repos/{owner}/{repo} \
  --jq '{squash: .allow_squash_merge, rebase: .allow_rebase_merge, merge: .allow_merge_commit, autoMerge: .allow_auto_merge}'
gh api repos/{owner}/{repo}/rules/branches/<base>
```

The first gives the repository's switches; `autoMerge` false means `auto-merge` falls back to
`direct`. The second lists the rules on the base: a `pull_request` rule's
`parameters.allowed_merge_methods` narrows the switches, and a `merge_queue` rule means the base
has a queue whose `parameters.merge_method` is the only method. `gh api` errors with 404 on a
repository where the token cannot read rules: take the switches alone and say so.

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
