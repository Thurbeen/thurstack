# change-through-git

**Rule.** Every change, to code, configuration or infrastructure, goes through git: a branch, a
reviewed change on the forge, the repository's own checks. No edits by hand on a running system.

**Why.** Git gives every change a review, a record and a way back. A hand edit has none of these
and is lost or overwritten on the next deploy.

**Check.**

- The fix is a change with a link, not a list of commands someone ran.
- Emergency actions taken at a gate are followed by a change that makes them permanent or undoes
  them.
- Workers open changes but never merge them.
