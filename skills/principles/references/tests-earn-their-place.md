# tests-earn-their-place

**Rule.** Every test guards a real risk or a decision someone made. Write the kind of test that
catches that risk cheapest, and delete a test that guards nothing.

- Name the risk before writing the test: a bug that came back, a contract a consumer relies on,
  a dependency rule, a budget in milliseconds, input an outsider controls.
- No test exists for a coverage number. Coverage shows what no test runs; it is not a goal.
- A test proves it guards its risk: break the line it covers and it fails.
- A test that passes whatever the code does, that only repeats the implementation, or that
  pins details no one decided is deleted in the change that finds it.
- Pick from every kind (unit, integration, end-to-end, architecture, approval, property,
  contract, mutation, performance, load, fuzz, security, accessibility, visual, migration),
  record why each was chosen or skipped, and run each where it costs least: fast kinds in the
  gate, slow ones on a schedule.

**Why.** A test costs time on every run and work on every change that touches it. One that
guards nothing still costs both, and teaches people that a red build means little. A suite of
tests that each guard something is smaller, faster and believed.

**Check.**

- Each new test names, in its name or the change description, the risk or decision it guards.
- Breaking the guarded line makes it fail.
- The change records the kinds chosen and skipped, each with its reason.
- No test was added only to raise coverage; no-value tests found on the way were deleted.
