# root-cause

**Rule.** Find why the problem happens and fix that, not the place where it shows.

For a live problem, read before touching anything:

1. **Prior knowledge.** `git log --grep='Solution:'` for the failing component, and the
   project's own runbooks and diagnosis skill when it has them.
2. **When did it start?** Find the first bad data point and list what changed around it:
   merged changes, deploys, flag flips, configuration, traffic, dependencies, the platform.
3. **Read in parallel**, one read-only subagent per signal, each returning facts with their
   query and timestamp.
4. **Hypotheses.** For each candidate cause, what it predicts and whether the evidence agrees.
   Keep the one every piece of evidence agrees with. When none fits and only an experiment can
   tell them apart, the cause is "unknown": hand the hypotheses to the router's ad-hoc work.

**Why.** A fix at the symptom leaves the cause to surface again somewhere else, often in a form
that is harder to trace.

**Check.**

- The change description states the cause in one sentence, with the evidence that points to it.
- Ask "why" again of the stated cause; if the answer is still inside our code, keep going.
- Retries, timeouts and guards added without a stated cause are a smell.
- When two fixes that rest on the same premise have failed, write the premise down and test it
  before a third fix.
