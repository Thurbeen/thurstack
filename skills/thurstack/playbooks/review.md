---
name: review
group: deliver
when: an opened change to review
stages:
  - id: review
    skill: review
    outputs: {verdict: string!, confidence: number!, findings: array}
fanout: {dimensions: subagents}
done_when:
  - a verdict with a confidence, and every finding with its evidence
---

# Review

Review a change that is already open, usually one a person opened.

## review

Run the review skill on the change: architecture first, then correctness, tests, security and
the repository's own rules, one subagent per dimension. Read the change's state from Fleet when
it follows the change. Post on the change only when `review.post` is true; otherwise the verdict,
confidence and findings are the result.
