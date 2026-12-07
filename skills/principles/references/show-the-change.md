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
code, or an image uploaded to the forge). Commit no file only to show it: the artefact never
lands in a commit (`no-heavy-files`).

**Reuse the project's recipe.** When the project's verification skill or agent has a recipe
for the artefact (a recording of the web app, a diagram rendered from its config, a CLI
transcript), use it, so a reviewer can rerun it. Without one, produce it by hand and, when it
is a repeatable pattern, declare a Finding suggesting the project add the recipe
(`knowledge-lives-in-the-project`).

## The description

The artefact first, then the four headings of the publish skill's
`templates/change-request-body.md`, in order:
`## Intent`, `## What Changed`, `## Risk Assessment`, `## Testing`. Each instruction comment is
answered and deleted; the whole stays under 40 lines plus the artefact. The learn stage's
`Solution:` note follows `## Testing`. Run the unslop skill on it.

**Why.** A reviewer who sees what changed in one look reviews the right thing first. A recipe
the project keeps makes that look cheap on every change, and rerunnable by the reviewer.

**Check.**

- The first thing in the description is the artefact, of the kind the table names, showing the
  before and the after from the final commit.
- After the artefact come the template's four headings, in its order and spelling, with no
  instruction comment left.
- No file in the change exists only to illustrate it, and `no-heavy-files`' check passes.
- A project whose verification skill or agent has an artefact recipe got its artefact from it.
