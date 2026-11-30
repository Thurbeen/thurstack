# small-commits

**Rule.** Make small commits, each with one intent, written as Conventional Commits
(`type(scope): summary`) with the types and scopes the repository allows.

**Why.** Small commits are easy to review, revert and bisect. A conventional subject feeds
version bumps and changelogs without manual work.

**Check.**

- Each commit message parses as a Conventional Commit and uses an allowed scope.
- No commit mixes a refactor with a behaviour change.
- When a change is squash-merged, its title is the commit, so the title follows the same rule.
  When it is rebased or merged with a merge commit, every commit on the branch lands as it is.
