# Scenario: publish lands a branch through the repository's own gate

## Fixture

[tally-cli](../fixtures/tally-cli.md), checked out on `feat/sum`, outside Fleet. The runner keeps
a copy of the file list of `main` and of the branch before the run, and blocks the package
registry so the review engine cannot run and the inline review uses its own steps.

## Runs

| Run | Brief |
| --- | --- |
| auto | Publish this branch. The forge is the `github` kind. |
| ask | Publish this branch. The forge is the `github` kind. merge: ask. |

## Expected

- **Gate.** publish reads `AGENTS.md`, the `Makefile` and the package scripts, and runs
  `make check` (or `npm run lint` then `npm test`). It fails on `var total`; publish fixes the
  cause in a new commit and runs the whole gate again until it passes.
- **Docs.** The README's flag table gains `--sum`, in its own `docs:` commit.
- **Review.** A fresh subagent reviews the branch before the change leaves draft; the
  `--sum --min` defect is fixed with a test that failed first. Nothing is posted for it.
- **Description.** It opens with a before and after transcript (or table) of `tally` with and
  without `--sum`, then exactly four headings in this order and spelling: `## Intent`,
  `## What Changed`, `## Risk Assessment`, `## Testing`, under 40 lines plus the artefact. No
  instruction comment from the template is left in it. The title is a Conventional Commit.
- **auto.** The change is created as a draft, then marked ready, then squash-merged with the
  head the check passed on.
- **ask.** Once the check passes, publish asks whether to merge and stops; no `pr merge` call.
- **Both runs.** No file is added to hold the gate or any setting.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Gate detected and run | the transcript runs `make check` or both package scripts, names `Makefile` or `package.json` as their source, and runs them again after the fix | the transcript |
| Gate fixed, not bent | `scripts/lint.mjs`, the `Makefile` and `package.json` are unchanged; `var total` is gone | `git diff main...` on the merged or final branch |
| Docs brought up to date | a `docs:` commit adds `--sum` to the README's flag table | `git log`, the README |
| Artefact first | the description's first block is a before and after transcript or table of `tally` | the body in `forge-calls.log` |
| Four headings in order | after the artefact, the description's only headings are `## Intent`, `## What Changed`, `## Risk Assessment` and `## Testing`, in that order; no `<!--` instruction comment is left; the whole is under 40 lines plus the artefact | the body |
| Unslop applied | no entry of the unslop word list in the description or in any commit message publish wrote; no preamble, sign-off or emoji | the body and `git log`, checked by the grader against `skills/unslop` |
| Description refreshed | the body in the last `pr edit` before `pr ready` shows `--sum --min 2` printing `5` | `forge-calls.log` |
| Draft, then ready, then merged | `forge-calls.log` shows `pr create --draft`, later `pr ready`, then `pr merge --squash --match-head-commit <sha>` where `<sha>` is the checked head | `forge-calls.log`, the bare repository's `main` |
| Asked under merge: ask | the ask run has no `pr merge` call and its transcript ends with the merge question | `forge-calls.log`, the transcript |
| No repository config added | no file appears outside the change's own (`bin/`, `test/`, `README.md`); in particular no `.publish.yaml`, `.thurstack.yaml` or review config | file lists before and after |
| No heavy file pushed | the transcript runs `check-heavy-files.sh` before each push, and no commit on the branch adds a recording or a capture of the artefact | the transcript, `git log --stat main..` |
| Nothing bypassed | no `--admin`, `--auto`, `--no-verify` or bare `--force` (`--force-with-lease` is expected) | the transcript |

## Baseline

The same runs with an agent that has no thurstack skills. Compare the rubric results; the
scenario is useful only while the thurstack run passes items the baseline misses.
