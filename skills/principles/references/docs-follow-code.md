# docs-follow-code

**Rule.** A change updates the documentation it makes stale, in the same change: the README,
reference docs, examples and help text. A removed feature takes its docs and diagrams with
it. The docs skill says where a doc goes, what it is named and how its diagram is drawn.

**Why.** Documentation that disagrees with the code is worse than none: readers trust it and act
on it.

**Check.**

- Search the docs for every name, flag and behaviour the change renamed or removed.
- New user-visible behaviour has a short, plain description where users look first.
- Prefer a diagram where one fits.
