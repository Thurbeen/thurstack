# Pending wiring

What the Fleet plugin must do when it lands, because the skills already here count on it. The
pull request that adds the plugin removes its lines here.

## Fleet plugin

- Runs a `Skill: figure-it-out.` brief in one Task: it does not turn an ad-hoc playbook into
  stage Tasks.
- Reads the custom declarations with the fields the fleet-worker skill gives them (`Decision`,
  `Ruling`, `Finding`, `Page`) and writes them back as they arrive.
- Under `review.mode: task`, creates the review stage's Task as soon as the build Task declares
  its change, not after the build Task's result (publish lands the change only once that
  review has posted), and amends it with each new head. It carries `review.post`,
  `review.engine` and `review.approveAt` from the ReviewSource into its brief.
