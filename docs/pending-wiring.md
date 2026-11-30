# Pending wiring

What the skills in [`evals/static/pending-skills.json`](../evals/static/pending-skills.json) must
do when they land, because skills that exist already count on it. The pull request that adds a
skill removes its lines here, so this list only shrinks.

## publish

- Runs the unslop skill on the change description and on every commit message it writes or
  amends, after the review fixes and before the change leaves draft.
- Enforces the `show-the-change` principle: the description opens with the before and after
  artefact, taken from the project's `verify-*` Artefact recipe when there is one, then follows
  the section order that principle's "The description" sets.
- Keeps the decision trail figure-it-out puts in the change description (its Decisions and
  verdict) when it rewrites the description.

## review

- Runs the unslop skill on every comment it posts and on the summary.

## fleet-worker

- Documents the `Draft` and `Decision` declarations figure-it-out makes, and the result mapping
  `verified` to `shipped`, `not-verified` to `failed`, `inconclusive` to `stuck`.
- The Fleet plugin runs a `Skill: figure-it-out.` brief in one Task: it does not turn an ad-hoc
  playbook into stage Tasks.
