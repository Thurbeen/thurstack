---
name: artifact
description: >-
  Shows people an HTML page (a report, plan, design, comparison or diagram) as a local file on a
  small read-only server of this machine, with a URL that stays the same for every revision. Works
  for any agent, and replaces the agent's own page or artifact service unless the user asks for
  that one. Use whenever a page is made for a person to look at, when a worker's Artifact is an
  HTML page, or when asked to serve, show or share an HTML file.
license: MIT
compatibility: Needs Node.js, which the skills CLI needs too.
---

# Artifact

The default for a page made for people is a self-contained HTML file, served from this machine.
Publish to a hosted page service, the agent's own included, only when the user asks for it.

## 1. Write the page

Write one HTML file with its styles, scripts and pictures inside it, and nothing loaded from
another host. When it needs more files, give it a folder of its own with an `index.html`. In Fleet
the file is inside the workspace. Keep it out of every commit.

## 2. Serve it

Run the script in the `scripts/` folder beside this file. It prints the URL and returns:

```sh
node <this skill's folder>/scripts/serve.mjs report.html
```

- It gives out that file only, or that folder without hidden files and links out of it. Never
  give it a folder that holds anything else.
- It keeps running after the turn. Run it again at any time: it prints the URL of the server that
  runs, or starts it again, at the same URL unless another program took the port.
- It listens on 127.0.0.1. Only the user sets another address, in `THURSTACK_ARTIFACT_HOST`:
  never set it yourself.
- When it fails, give the path of the file and say that it is not served, with the error.

## 3. Give the URL

Tell the reader three things: the URL, the path of the file, and that the URL works until the
server stops, on this machine only when it starts with `http://127.0.0.1`. A page that is gone
does not open: the browser says it cannot connect. The reader then opens the file, or asks for the
page again.

In Fleet, declare the Artifact (the fleet-worker skill has the fields), always with the file as
its `source`: a Mission Control draws the page from it. The URL is a view for everyone else, named
`page`, never `live`:

```sh
fleet declare <task> --json '{"kind":"Artifact","id":"report","type":"report","title":"Start-up time","revision":1,"source":{"path":"report.html","media":"text/html"},"renders":[{"renderer":"page","url":"http://127.0.0.1:20417/"}]}'
```

## 4. Revise it

Write the same file again: the URL shows the new revision when the reader reloads. In Fleet,
declare the next `revision` with the same `source` and URL.

## 5. Stop it

The server stops by itself within a minute after the Fleet Task is deleted or the page is removed,
and after a week without a reader. Outside Fleet, stop it when the work is done and say so:

```sh
node <this skill's folder>/scripts/serve.mjs --stop report.html
```

Principles: `simplest-solution`, `smallest-blast-radius`, `report-faithfully`, `no-heavy-files`.
