# least-work

**Rule.** Do the least work that meets the goal.

- Read only what the next action needs. A question one file answers does not get a scan of the
  repository.
- Reuse before writing: an existing tool, skill, script, helper or open change comes first.
- Make the smallest change, and prefer deleting to adding (`simplest-solution`).
- Stop once the goal is verified. Run no check, and gather no context, that no decision depends
  on.

**Why.** Every file read fills the context, every extra step costs budget, and every added line
must be reviewed and kept working. Work beyond the goal adds risk and buys nothing.

**Check.**

- Each file read and each command run fed a decision or the evidence.
- Nothing was written that an existing tool, skill or change already did.
- The work ended when the done check passed, not after a further sweep.
