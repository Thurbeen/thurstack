# Pending wiring

What the Fleet plugin must do when it lands, because the skills already here count on it. The
pull request that adds the plugin removes its lines here.

## Fleet plugin

- Runs a `Skill: figure-it-out.` brief in one Task: it does not turn an ad-hoc playbook into
  stage Tasks.
- Reads the custom declarations with the fields the fleet-worker skill gives them (`Decision`,
  `Ruling`, `Finding`, `Page`) and writes them back as they arrive.
- When a playbook's review stage runs `mode: task`, labels the build Task
  `thurstack.dev/review-source: <ReviewSource name>`. The ReviewSource then starts the review
  Task as soon as the build Task declares its change ([the plugin](plugin.md#reviewsource)).
