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
`scripts/check-heavy-files.sh` from the repository root: with no argument it scans the staged
files, with a base (`origin/<base>`) every file the branch adds or changes. It stops on any
recording (`.gif`, `.apng`, `.mp4`, `.m4v`, `.webm`, `.mov`, `.mkv`, `.avi`), any image over
500 KB and any file over 5 MB, and names each one. A file that was asked for passes with
`--allow <path>`, and the report says who asked. On a stop, take the files out of the commit
and put them where the table says; never pass `--allow` for a file nobody asked for.

Files already on the default branch stay: removing them from history rewrites it, and that is
a `delete` decision for a person.

**Why.** Git keeps every version of a binary forever. Each clone, fetch and CI run pays for it,
and a capture only helps the review of one change.

**Check.**

- The check ran before each push and its output is in the report.
- The diff against the base adds no file the check names, except files the brief or a person
  asked for by path.
- The description shows its artefact from the forge, not from a file the change adds.
