---
name: eval
group: deliver
when: run thurstack's own evals
stages:
  - id: select
    outputs: {cases: array!}
  - id: dispatch
    mode: inline
    outputs: {runs: array!}
  - id: grade
    mode: task
    outputs: {grades: array!}
  - id: report
    mode: inline
    outputs: {report: string!}
gates:
  - id: budget
    after: select
    approval: [spend]
    when: the selected runs exceed the budget the settings or the brief allow
    options: [approve, trim, drop]
    on_reject: {trim: select, drop: end}
fanout: {runs: child-tasks}
done_when:
  - every selected case ran, or its failure to run is reported
  - a grader that did not run the cases graded them
---

# Eval

Measure thurstack itself: the routing cases and the scenario cases, with and without thurstack.

```text
select ─[budget?]─► dispatch (child Task per case × harness) ─► grade (own Task) ─► report
```

## select

Pick the cases the brief asks for: routing cases, scenarios, or the ones a skill change touches.
List each case with the harnesses it runs on, plus a baseline run without thurstack.

## dispatch

One child Task per case and harness, in the same Fleet store, in waves that keep the inbox under
its limit. Subscribe to their results; end the turn and wait in the inbox.

## grade

A separate Task applies each case's rubric to the runs, so nothing grades itself. Cost and turns
come from the runs' telemetry.

## report

One table: case, harness, pass or fail against the rubric, the baseline's result, cost and
turns. Lead with regressions.
