# Pending wiring

What the skills in [`evals/static/pending-skills.json`](../evals/static/pending-skills.json) and
the Fleet plugin must do when they land, because what exists already counts on it. The pull
request that adds a skill or the plugin removes its lines here.

## publish

- Runs the unslop skill on the change description and on every commit message it writes or
  amends, after the review fixes and before the change leaves draft.
- Enforces the `show-the-change` principle: the description opens with the before and after
  artefact, taken from the project's `verify-*` Artefact recipe when there is one, then follows
  the section order that principle's "The description" sets.
- Keeps the decision trail figure-it-out puts in the change description (its Decisions and
  verdict) when it rewrites the description.
- Opens, answers, marks ready and merges the change as the fleet-worker skill's "The change on
  the forge" says, with its `references/forge/` commands and the worker mark on every post.

## review

- Runs the unslop skill on every comment it posts and on the summary.
- Ends every post with the worker mark, as the fleet-worker skill says.

## Fleet plugin

- Runs a `Skill: figure-it-out.` brief in one Task: it does not turn an ad-hoc playbook into
  stage Tasks.
- Reads the custom declarations with the fields the fleet-worker skill gives them (`Decision`,
  `Ruling`, `Finding`, `Page`) and writes them back as they arrive.
