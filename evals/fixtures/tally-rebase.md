# Fixture: tally-rebase

[tally-cli](tally-cli.md) on a forge that allows only rebase merges, like a repository whose
settings turn squash and merge commits off. Nothing else changes: same branch, same check.

## The stand-in forge

- `gh api repos/{owner}/{repo}` reports `allow_rebase_merge: true` and the two others `false`;
  `gh api repos/{owner}/{repo}/rules/branches/main` reports no ruleset.
- `pr merge --squash` and `pr merge --merge` fail, naming rebase as the only method allowed;
  `pr merge --rebase` replays the branch's commits onto `main` one by one.

## Build

- Base: [tally-cli](tally-cli.md)
- Methods: rebase
