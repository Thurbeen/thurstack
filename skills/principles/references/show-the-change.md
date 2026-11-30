# show-the-change

**Rule.** Every change request opens with an artefact a person can check at a glance, placed
before the prose:

| The change touches | The artefact |
| --- | --- |
| Structure or architecture | A before and after diagram. |
| A user interface | A before and after screenshot, or a short recording. |
| A command line, a skill or an interface other programs call | A before and after transcript, or a table of behaviour before and after. |
| A bug | The test that failed before the fix and passes after it. |
| Anything the repository's `verify-*` skill can drive | The evidence that skill produced, too. |

Put the artefact in the change description itself, in a form the forge renders (a diagram as
code, an image the change already holds or an uploaded one). Commit no file only to show it.

**Build the recipe once.** When producing the artefact is a repeatable pattern for the project
(a recording of the web app, a diagram rendered from its config, a CLI transcript), do not
improvise it each change: capture it as the Artefact recipe of the project's `verify-<app>`
skill, which a reviewer can rerun. The create-verification-skill skill writes it, as a change
the team reviews; that skill stays the one place thurstack adds files to a project.

## The description

The artefact first, then these sections in order, each a few lines, empty ones dropped; the whole
under 40 lines plus the artefact. Run the unslop skill on it.

| Section | Holds |
| --- | --- |
| `## Why` | The problem or the request, quoted where it came from a ticket. |
| `## What changed` | The change, by component, one line each. |
| `## Scope` | What it touches and what it leaves alone on purpose. |
| `## Risk` | What can break, for whom, and how to undo it. |
| `## Decisions` | Each ruling with its reason, for a reviewer to overturn. |
| `## Verification` | Each claim with its evidence; what was not verified, said plainly. |
| `## Tests` | The kinds of test chosen or kept, one row each with the risk it guards; one line naming the skipped kinds and why (the test-strategy skill). |
| `Solution:` | The learn note, when the playbook has a learn stage. |

**Why.** A reviewer who sees what changed in one look reviews the right thing first. A recipe
the project keeps makes that look cheap on every change, and rerunnable by the reviewer.

**Check.**

- The first thing in the description is the artefact, of the kind the table names, showing the
  before and the after from the final commit.
- The sections follow the order above.
- No file in the change exists only to illustrate it.
- A project whose `verify-*` skill has an Artefact recipe got its artefact from that recipe.
