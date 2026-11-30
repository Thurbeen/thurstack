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

Run the review skill on the change in its task mode: architecture first, then correctness,
security, failure modes, tests and the repository's own rules, one subagent per dimension. Read
the change's state from Fleet when it follows the change. Post on the change only when
`review.post` is true; otherwise the verdict, confidence and findings are the result. Each new
push arrives as an amendment: review what moved, recheck the open findings, record a result for
the new generation. Never approve unless `review.approveAt` is set, and never merge.
