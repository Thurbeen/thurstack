# root-cause

**Rule.** Find why the problem happens and fix that, not the place where it shows.

**Why.** A fix at the symptom leaves the cause to surface again somewhere else, often in a form
that is harder to trace.

**Check.**

- The change description states the cause in one sentence, with the evidence that points to it.
- Ask "why" again of the stated cause; if the answer is still inside our code, keep going.
- Retries, timeouts and guards added without a stated cause are a smell.
- When two fixes that rest on the same premise have failed, write the premise down and test it
  before a third fix.
