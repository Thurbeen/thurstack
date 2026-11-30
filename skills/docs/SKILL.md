---
name: docs
description: >-
  Keeps a project's documentation few, plain and shaped like the system it describes: short
  Markdown files with plain names, a docs tree that maps the architecture and its decisions,
  and small SVG diagrams that read in light and dark themes, kept beside the doc that uses them.
  Changes or removes docs in the same change as the code. Use to write, restructure, merge or
  prune documentation, to draw an architecture or flow diagram for it, and when build or
  publish updates the docs a change made stale.
license: MIT
---

# Docs

The docs are a map of what is built: where each part lives, what it does, and why it is that
way. When the repository's agent or contributing guide sets its own docs rules, those win; the
rules below fill the gaps.

## Rules

| Rule | What it means |
| --- | --- |
| Plain and short | Markdown, the reader's question answered first, one topic per file. Run the unslop skill on what you write. |
| Plain names | Lowercase kebab-case, named after the thing: `architecture.md`, `features.md`, `review-source.md`. No version, date or state in a name (`-v2`, `-2024-03`, `-new`, `-old`): git keeps the history. |
| One index per folder | `docs/` and each folder under it have one `README.md`: one line per doc or subfolder, in reading order, plus the overview diagram for `docs/` itself. The root README links to it. |
| Few files | Merge into the file that owns the topic, or delete what is stale, before adding one. A new file earns its place only by owning a part of the system no other file covers. |
| The tree maps the system | The docs tree follows the code's components, not the order things were written. A part with several pieces of one kind gets a folder with one file per piece. |
| Decisions beside their part | A decision goes in a `## Decisions` section of the doc for the part it shapes: the choice, the reason, the option turned down. One that spans parts goes in `architecture.md`. |
| Docs move with code | A behaviour change changes its doc in the same change; a removed feature takes its doc, its diagram and the links to them with it (`docs-follow-code`). |

A project with a plugin of three resource kinds, for example:

```text
README.md              what it is, how to start, a link to docs/README.md
docs/
  README.md            the index: one line per doc, in reading order
  architecture.md      the parts, how they talk, the decisions that span them
  architecture.svg     its diagram, beside it
  features.md          what a user can do, one section per feature
  plugin/
    README.md          what the plugin adds, a table of its kinds
    work-source.md     one file per kind: what it is for, its spec, its decisions
    work-item.md
    review.md
```

## Diagrams

Draw one when structure, flow or state has more than three connected parts (`diagram-first`).

- **SVG by default**, written by hand so it stays small and editable: start from the
  [template](references/diagram.svg). Text is `<text>`, not outlined paths. Icons are small
  vector `<symbol>`s that say what a box is (a person, a service, a database, a queue). No
  embedded raster over 4 KB.
- **Both themes.** The background is transparent; colours sit in a `<style>` block with a
  `@media (prefers-color-scheme: dark)` rule that overrides them. Look at it rendered in both:
  a browser, or any renderer at hand, with the dark scheme forced once.
- **Readable by tools.** A `viewBox` and no fixed size, `role="img"` with a `<title>` and a
  `<desc>`, so it scales and screen readers name it.
- **Mermaid or a text block** instead, when the diagram is a short sequence or flowchart that
  the forge renders and an SVG adds nothing.
- **Beside its doc**, with the same stem (`architecture.svg` next to `architecture.md`), and
  linked from it: `![The parts and how they talk](architecture.svg)`. A diagram no doc links to
  is deleted.

## Update docs for a change

build and publish run this on every change.

1. List each name, flag, command, setting and behaviour the change added, renamed or removed.
2. Search the docs and the README for each one.
3. Fix it in the file that owns it. A rename of a part renames its doc. A removal deletes its
   section, or its file and diagram, and every link to them.
4. Add a file only when the change adds a part no file owns.
5. Run the checks below.

A doc that was already wrong before the change is a Finding, not part of the change.

## Restructure the docs

When asked to tidy, restructure or prune them:

1. **Map the code**: its components, and the parts a reader looks up (commands, modules,
   resource kinds, services).
2. **Map the docs**: each file, the code it covers, and whether it is still true. Read the code
   to check, not an old diagram.
3. **Write the target tree**: one owner file per part. Each current file is kept, merged into
   its owner, or deleted when it is stale, duplicated or describes removed code.
4. **Move with `git mv`**, fix every link, and keep the README to what it is, how to start, and
   links into `docs/`.
5. **Run the checks**, and put the tree before and after in the change description
   (`show-the-change`).

## Checks

Run what the repository already has; otherwise check by hand:

- every name under `docs/` is lowercase kebab-case, with no version or date;
- every SVG parses as XML, has a `viewBox`, a `prefers-color-scheme` rule and no embedded
  raster over 4 KB;
- every SVG under `docs/` is linked from a doc, and every relative link resolves;
- a search for each removed name finds nothing.

Principles: `docs-follow-code`, `least-work`, `simplest-solution`, `diagram-first`,
`show-the-change`, `prove-it-works`.
