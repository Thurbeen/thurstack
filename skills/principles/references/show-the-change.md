# show-the-change

**Rule.** Every change request opens with an artefact a person can check at a glance, placed
before the prose:

| The change touches | The artefact |
| --- | --- |
| Structure or architecture | A before and after diagram. |
| A user interface | A before and after screenshot, or a short recording. |
| A command line, a skill or an interface other programs call | A before and after transcript, or a table of behaviour before and after. |
| A bug | The test that failed before the fix and passes after it. |
| Anything the project's own verification skill or agent can drive | The evidence it produced, too. |

Put the artefact in the change description itself, in a form the forge renders (a diagram as
code, an image the change already holds or an uploaded one). Commit no file only to show it.

**Reuse the project's recipe.** When the project's verification skill or agent has a recipe
for the artefact (a recording of the web app, a diagram rendered from its config, a CLI
transcript), use it, so a reviewer can rerun it. Without one, produce it by hand and, when it
is a repeatable pattern, declare a Finding suggesting the project add the recipe
(`knowledge-lives-in-the-project`).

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
| `## Tests` | The kinds of test chosen or kept, one row each with the risk it guards; one line naming the kinds left out and why. |
| `Solution:` | The learn note, when the playbook has a learn stage. |

**Why.** A reviewer who sees what changed in one look reviews the right thing first. A recipe
the project keeps makes that look cheap on every change, and rerunnable by the reviewer.

**Check.**

- The first thing in the description is the artefact, of the kind the table names, showing the
  before and the after from the final commit.
- The sections follow the order above.
- No file in the change exists only to illustrate it.
- A project whose verification skill or agent has an artefact recipe got its artefact from it.
