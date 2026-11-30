---
name: cut-test-time
group: deliver
when: the test job takes 14 minutes in CI; bring it under 5 without dropping a test
stages:
  - id: baseline
    outputs: {baseline: object!}
  - id: profile
    mode: inline
    outputs: {hotspots: array!}
  - id: spike
    mode: inline
    outputs: {verdict: string!}
  - id: units
    skill: build
    mode: inline
    then: publish
    outputs: {changeUrl: string!, evidence: array!}
  - id: review
    skill: review
    mode: inline
  - id: verify
    mode: inline
    outputs: {verdict: string!, evidence: array!}
fanout: {hotspots: subagents}
done_when:
  - three CI runs on the final commit each finish the test job in under 5 minutes
  - the final commit runs as many tests as the baseline, and all pass
---

# Cut test time

An example of an ad-hoc playbook that figure-it-out writes. Rigor: reversible through git, but
the test job is shared by every change, so every unit is measured before the next starts and a
fresh subagent re-runs each measure.

```text
baseline ─► profile ─► spike ─► units (one hotspot each) → publish ─► review ─► verify
```

## baseline

Run the test job three times on the default branch. Record the wall time of each run, the test
count and the ten slowest tests. This is the number every unit compares against.

## profile

One subagent per test package reports where its time goes: set-up, waiting, the tests
themselves. Rank the hotspots by minutes saved if removed.

## spike

The riskiest unknown: do the integration tests pass when they run in parallel? Run them in
parallel once, on a throwaway branch. Hypothesis: they pass, and the job drops below 8 minutes.
If they fail on shared state, the units below start with isolating that state.

## units

One unit per hotspot, biggest first, each through build on its own commit. For each: the
hypothesis with its expected minutes, the smallest change, the job measured three times, kept
when it is faster and the test count is unchanged, reverted otherwise. Each result is a Decision.

## review

A fresh subagent reviews the branch, inline, before the change leaves draft.

## verify

Run the done check on the final commit: three CI runs, each under 5 minutes, with the baseline
test count, all passing. The verdict is `verified`, `not-verified` or `inconclusive`.
