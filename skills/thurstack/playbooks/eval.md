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
The runner in `evals/runner` of the thurstack checkout does the work; this playbook says when
each part runs.

```text
select (dry run) ─[budget?]─► dispatch (--spend: runs, then graders) ─► grade ─► report
```

## select

Pick the cases the brief asks for: routing cases, scenarios, or the ones a skill change touches.
Plan them with a dry run from the thurstack checkout:

```sh
pnpm eval --dry-run --harness <harness,...> [--only <case or scenario>]...
```

It lists every Task it would start (each case on each harness, each scenario run with
thurstack and as a baseline without it, one grader per scenario) and each case it cannot run,
with the reason. It dispatches nothing. Report a case it cannot run as not run, never as passed.

## dispatch

Real runs spend money and need each harness's login, so they wait for the budget gate unless
the brief or the settings already allow that many runs.

```sh
pnpm eval --spend --harness <harness,...> --baseline-host <place without thurstack> [--only ...]
```

The runner makes a throwaway Fleet store, builds each fixture, installs this checkout's skills
into the runs with thurstack, starts the runs a few at a time and waits for their results
itself. Start it where it can keep running, then end the turn.

## grade

The runner starts one grader Task per scenario once the runs are done. It applies the rubric to
every run's folder and result, so nothing grades itself. Routing cases need no grader: the pick
is compared with the case.

## report

The runner writes `report.md` and `report.json` into the store: case, harness, pass or fail,
the baseline's score, cost and turns, and one result per rubric item. Failures lead. To compare
two versions of the skills, give `--ref` once per version and `--repeat k`; the report then
opens with a pass rate per item and version and says when a difference is within noise. An
exporter named in the environment also sends the runs to an experiment tracker. For cost and turns, run
`pnpm eval report --store <dir> --telemetry <OTLP JSON lines>` with the collector's export.
Then `pnpm eval clean --store <dir>` ends the sessions and deletes the store.
