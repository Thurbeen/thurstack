# Engine: thurview

The review skill drives the thurview CLI on a change that is open on the forge. thurview keeps
the review's state on the change itself: one summary it edits in place, one thread per finding,
and hidden markers that tell it what it already posted.

The version is pinned in the command below so the flags this file maps stay stable; Renovate
proposes each new release, and the bump is reviewed against this file.

```sh
npx --yes thurview@0.43.1 pr-review --help
```

Below, `thurview` stands for `npx --yes thurview@0.43.1`. The engine is absent when that
command fails (no Node 22, no registry, no forge CLI logged in). Then the review skill's own
steps are the whole review, posted with the forge file's commands. Say which one ran in the
result.

## What the skill maps

| The skill | thurview |
| --- | --- |
| Read the change, its open findings and other reviewers' threads | `pr-review status --change <url> --no-eyes` |
| A finding | an entry of `findings` in `pass.json`: `category`, `severity`, `path`, `line`, `title` (the claim), `body` (the fix) |
| A recheck on a new head | one entry of `assessments` per finding `status` lists under `reassess`: `fixed`, `still-present` or `partial`, with `evidence` |
| Another reviewer's thread | one entry of `others`: `agree`, `disagree`, `duplicate` or `fixed`, with a `note` |
| `confidence` | `confidence`; `sync` refuses one above what the open findings allow |
| The worker mark | `signoff`: `<!-- fleet:worker <task uid> -->`, so it ends the summary, every thread and every reply |
| `review.approveAt` | `--approve-at <n>` on every `sync`; without it nothing is approved |

`pass.json` also needs `head` (the full commit reviewed), `reason` (one sentence),
`architecture`, `security`, `risk` (one to five lines) and `change`. It lives outside the
checkout. `thurview pr-review status --change <url> --full` prints the categories and scales.

## By mode

- **Inline, change open as a draft.**
  `thurview pr-review sync --change <url> --file pass.json --dry-run` checks the pass and
  prints the summary without posting it; the worker fixes the findings. Without `review.post`,
  never run `sync` without `--dry-run`.
- **Post.** The same command with `--dry-run`, then without it. Run the unslop skill on every
  text field before writing `pass.json`.
- **Task.** On each amendment: `status`, review the new head, `sync`. Never run
  `pr-review wait`: it blocks the session, and Fleet's amendment already says a push arrived.

thurview never merges, closes or pushes. It reads the account `gh` or `glab` is logged in as;
the review never switches it.

## Permission to post

A review Task posts without a person. Fleet delivers its brief and each amendment as a message
from another session, and Claude Code in auto mode does not take such a message as consent to
write to an outside system: without a rule it can refuse the post, and the Task ends `stuck`. The
operator adds this rule to `permissions.allow` in the user settings of the session's host:

```json
{"permissions": {"allow": ["Bash(npx --yes thurview@0.43.1 pr-review sync *)"]}}
```

It covers what `sync` writes: the summary, the finding threads, their replies and resolutions,
and an approval under `--approve-at`. `sync` never merges or pushes.
