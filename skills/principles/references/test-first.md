# test-first

**Rule.** Before fixing anything, write an end-to-end test that reproduces the problem. Start
the fix only once that test fails, and fails for the right reason. Where no test can run
before the fix (infrastructure, configuration, a live system), a plan or dry run that shows the
problem plays its part, and the change carries its output.

**Why.** A test that fails first proves the problem is understood and proves the fix is what
made it pass. A test written after the fix often passes for reasons unrelated to the change.

**Check.**

- The test exists in the change and exercises the behaviour from the outside.
- It was run before the fix and its failure message names the problem, not a typo or a missing
  import.
- It passes after the fix, with no other test weakened.
- Where no test could run first, the change carries the plan or dry run output from before and
  after the fix.
