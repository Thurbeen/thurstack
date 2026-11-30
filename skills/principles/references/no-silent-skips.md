# no-silent-skips

**Rule.** When a step is skipped, cut short or replaced, say so and say why. Never drop a check,
test or stage quietly.

**Why.** A silent skip looks like a pass. The reader cannot ask about a step they do not know was
missed.

**Check.**

- Every step of the playbook or plan is reported as done, skipped (with reason) or failed.
- Disabled or deleted tests are listed in the change description.
