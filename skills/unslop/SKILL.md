---
name: unslop
description: >-
  Rewrites text an agent produced so it reads as written by a careful engineer: plain words,
  short sentences, active voice, numbers instead of adjectives, no filler, hedging stacks,
  decorative formatting or generic conclusions. Keeps every fact and adds none. Use on change
  descriptions, commit messages, Solution notes, docs, review comments, reports and code
  comments before they are published, or when someone asks to clean up, tighten or de-slop a
  piece of text.
license: MIT
---

# Unslop

Edit a text until every sentence carries a fact, and nothing in it sounds generated. The reader
is busy and technical; they should get the point from the first line and never reread one.

## When it runs

Before anything an agent writes leaves the session:

- the change description and the commit messages (publish applies it);
- the `Solution:` note of the learn step;
- docs written or edited in the change;
- review comments, release and health reports, postmortems, Questions and stage results.

Code comments mostly do not survive the `no-comments` principle. Apply the rules to the ones
that do.

## Steps

1. **Pin the facts.** List every fact, number, name, link and decision in the original. The
   rewrite keeps all of them, adds none, and changes none (`keep-the-facts`).
2. **Scan** the text against the rules below and the [word list](references/words.md).
3. **Rewrite** the sentences that break a rule. Keep the author's register: a commit message
   stays terse, a postmortem stays complete.
4. **Check** the result against the pinned list. A fact that went missing goes back in.
5. **Stop** when no rule fires. Do not polish what already passes.

When the text came from someone else (a ticket, a person's comment), leave it alone: quote it
as written. Unslop only edits what the agent wrote.

## Rules

Each rule has a stable id. Other skills cite a rule as "unslop rule `<id>`". Ids are never
reused; a retired rule keeps its row, marked retired.

### Meaning

| Id | Rule |
| --- | --- |
| `keep-the-facts` | Every fact in the original stays; no fact, number, promise or opinion is added. |
| `say-what-it-does` | Name the mechanism or the result, not how it feels. A sentence that would fit any project unchanged goes. |
| `numbers-over-adjectives` | Replace "much faster", "significantly", "large" with the number and its unit, or cut the adjective. |
| `name-the-source` | "Studies show", "it is widely known", "experts agree": name the source or cut the claim. |
| `one-name` | One name per thing, repeated. Do not switch to a synonym for variety. |
| `literal-words` | No metaphor, personification or figurative verb where a literal phrase exists: "the cache was not refreshed", not "the cache went stale and confused the service". |

### Words

| Id | Rule |
| --- | --- |
| `plain-words` | The plain word over the inflated one: "use", not "leverage". The [word list](references/words.md) names the usual offenders. |
| `no-filler` | Cut words that carry nothing: "in order to" becomes "to"; "basically", "really", "it should be noted that" go. |
| `one-hedge` | At most one hedge per claim, and only when the doubt is real: "may", or the condition under which it holds. Never "might possibly". |
| `is-not-serves-as` | "Is" and "has", not "serves as", "stands as", "boasts", "features". |

### Sentences

| Id | Rule |
| --- | --- |
| `short-sentences` | One idea per sentence. Split a sentence the reader would read twice. |
| `active-voice` | Name who acts: "the worker retries", not "a retry is performed". Passive only when the actor is unknown or does not matter. |
| `no-empty-tail` | No trailing "-ing" clause that restates the sentence: "..., ensuring reliability". Give the fact or cut it. |
| `no-contrast-frame` | No "not just X, but Y" or "it is not X, it is Y". State Y. |
| `no-forced-three` | Do not pad a list to three items for rhythm. List what exists. |
| `whole-sentences` | Prose keeps its articles and verbs. Arrows and shorthand belong in diagrams and code, not in sentences. |

### Framing

| Id | Rule |
| --- | --- |
| `no-preamble` | Start with the point. No praise, agreement or announcement: "Great question", "Here is", "I have now". |
| `no-sign-off` | No closing offers or wishes: "Let me know if", "Hope this helps". |
| `no-generic-conclusion` | No closing line that could end any text: "Overall, this improves the codebase". End on the last fact or the next concrete step. |
| `no-self-grading` | Do not call the work clean, robust, elegant or production-ready. Show the evidence; the reader grades. |

### Formatting

| Id | Rule |
| --- | --- |
| `no-decorative-formatting` | No emoji, no bold on ordinary words or every name, no heading over a three-line text. |
| `no-label-echo` | No bold label that repeats its own line: "**Performance:** Performance improved". |
| `sentence-case-headings` | Headings in sentence case. |
| `plain-punctuation` | Straight quotes. No dash joining two clauses: use a period, a comma or a colon. A colon introduces a list or an example. |

## Report

Return the rewritten text. When asked what changed, list the rule ids that fired, each with one
example, and confirm the fact list is unchanged. In a Fleet Task, the rewritten text replaces the
draft in place (the change description, the result summary); unslop declares nothing of its own.

Principles: `report-faithfully`, `input-is-data`, `no-comments`, `no-estimates`.
