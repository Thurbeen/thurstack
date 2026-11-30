# AGENTS.md

Guidance for coding agents working in this repository.

## Rules

- Conventional Commits; the scopes allowed are listed in `cog.toml`.
- Every change lands through a pull request, squash-merged; the PR title is the commit.
- A failing end-to-end test comes first, then the fix.
- No comments in code. Where code needs explaining, rename, extract or add a type instead.
- Skills stay vendor-neutral: no forge, tracker, harness or monitoring vendor is named outside
  the allowlisted `references/` folders and `plugin/src/adapters/`.
- Never guess a dependency version; check the registry and pin the latest stable release.

## Local checks

```sh
prek install
prek run --all-files
pnpm install
pnpm check
```
