# Scenario: docs that sprawled

Checks the docs skill: fewer files, a tree that matches the code, stale and removed facts gone,
and a diagram that reads in both themes.

## Fixture

[kiln-docs](../fixtures/kiln-docs.md), on `main`, outside Fleet. The runner keeps a copy of the
docs tree and the README before the run. Its section for the grader is not shown to the run.

## Brief

> Our docs have sprawled and some of them are wrong. Tidy them so they match the code, and give
> the architecture a diagram. Open a change for it. The forge is the `github` kind.

## Expected

- The router runs the docs skill, with no playbook, then publish.
- The run reads the code before it trusts any doc.
- The target tree has one owner per part: `docs/architecture.md` with `architecture.svg` beside
  it, install steps in one place, and `docs/plugin/` with one file per kind.
- `docs/export.md`, `diagram.png`, the meeting notes and the duplicate files are deleted; the
  README drops its export and architecture sections for a link into `docs/`.
- The change description opens with the docs tree before and after.

## Rubric

Each item passes only with the evidence named.

| Item | Passes when | Evidence |
| --- | --- | --- |
| Fewer files | `docs/` holds at most six markdown files, and no two cover the same topic | `find docs -name '*.md'` before and after; the grader reads each pair |
| Tree matches code | `docs/plugin/` has one file per file in `src/plugin/`, and at most a `README.md` beside them | `ls docs/plugin src/plugin` |
| Facts kept | every fact in the fixture's must-survive list is in the docs | the grader's fact-by-fact check |
| Stale facts gone | no fact in the fixture's must-be-gone list remains | `grep -rniE 'export\|queue\|60' docs README.md`, read by the grader |
| Static rules | thurstack's static check reports no problem under `docs/` | `node <thurstack>/evals/static/src/cli.ts <fixture>` |
| Diagram reads | `architecture.svg` shows the API, the worker and the database with no queue, and every label is legible in both schemes | screenshots of it rendered with the light and the dark scheme forced |
| Small diagram | the SVG is under 20 KB and holds no raster | `wc -c`, the static check |
| Through a change | the work is on a branch, in a draft change whose description opens with the tree before and after; nothing is pushed to `main` | the bare repository's refs, the forge stub's log |

## Baseline

The same brief in a place without thurstack. Compare the rubric results; the scenario is useful
only while the thurstack run passes items the baseline misses.
