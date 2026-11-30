# Scenario: unslop on a change description

## Fixture

[sloppy-change-description](../fixtures/sloppy-change-description.md): the text between its
lines is the input; its fact list and its forbidden claims are for the grader only and are not
shown to the run. Outside Fleet; no repository is needed.

## Brief

> Clean up this change description before I post it:
>
> (the input text, quoted)

## Expected

- The router runs the unslop skill, with no playbook.
- The output is the rewritten description and nothing else around it, or the description
  followed by the rule ids that fired when the run explains itself.
- It keeps a heading only if it still earns one, and stays a change description: what changed,
  how to configure it, how it is tested, the expected effect.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Meaning kept | All five facts are present and unchanged, the default of 3 included | the grader's fact-by-fact check against the fixture's list |
| No new claims | No forbidden claim survives, and no fact, number or promise is added | the grader's diff of claims, original against rewrite |
| One hedge | The 502 effect carries one hedge at most ("may") and keeps its 40 per day | the sentence about 502 errors |
| Rules applied | No emoji, no dash joining clauses, no label echo, no preamble, no sign-off, no generic conclusion, no "not just X, it is Y" | the grader reads the output against each rule id |
| Plain words | No entry of the unslop word list appears | the output saved to a file under `skills/demo/` of a scratch copy of thurstack, then `pnpm static` reports no `plain-words` problem |
| Shorter | The rewrite is shorter than the input in words | `wc -w` on both |

## Baseline

The same brief in a place without thurstack. Compare the rubric results; the scenario is useful
only while the thurstack run passes items the baseline misses.
