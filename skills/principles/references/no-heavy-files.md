# no-heavy-files

**Rule.** Commit no heavy or review-only file unless the brief or a person asked for that file
in the repository: no GIF, video or other recording, no large screenshot or capture, no file
over the size limit, no before and after artefact.

| The file | Where it goes |
| --- | --- |
| A before and after artefact | On the change: its description, a comment or an upload to the forge. Or a private folder outside the checkout. |
| Demo media the project publishes | A release asset, or wherever the project already hosts media outside git. Docs link to it there. |
| Any other recording, capture or large binary | Outside the checkout, unless asked for by path. |

**The check.** Before a commit, and again before every push, run the publish skill's
`scripts/check-heavy-files.sh`: with no argument it scans the staged files, with a base
(`origin/<base>`) every file each of the branch's commits adds or changes, so a file added and
then deleted still counts. It stops on any recording (`.gif`, `.apng`, `.mp4`, `.m4v`,
`.webm`, `.mov`, `.mkv`, `.avi`, `.mpeg`, `.mpg`, `.ogv`, `.flv`, `.wmv`, `.3gp`), any image
over 500 KiB and any file over 5 MiB, and names each one. A base that does not exist is a
stop too. A file that was asked for passes with `--allow <path from the repository root>`,
and the worker's report says who asked; never pass it for a file nobody asked for.

On a stop, rewrite the branch's own unmerged commits so none of them holds the files (a
commit that deletes them still pushes them), put them where the table says, and run the
check again. The check sees only type and size: a small before and after screenshot passes
it and still stays out of the commit.

Files already on the default branch stay: removing them from history rewrites it, and that is
a `delete` decision for a person.

**Why.** Git keeps every version of a binary forever. Each clone, fetch and CI run pays for it,
and a capture only helps the review of one change.

**Check.**

- The check ran before each push and its output is in the report.
- The diff against the base adds no file the check names, except files the brief or a person
  asked for by path.
- The description shows its artefact from the forge, not from a file the change adds.
