# Fixture: kiln-docs

A small service whose docs have sprawled. The scenario runner creates it before each run, with
the same stand-in forge as [tally-cli](tally-cli.md): a bare `origin` and a forge stub that logs
every call.

## The code

- `src/api/server.ts`: the HTTP API. `KILN_ADDR` (default `127.0.0.1:7070`).
- `src/worker/poll.ts`: claims due jobs from the database every `KILN_POLL_MS` (default `2000`).
  There is no queue: the worker polls the database.
- `src/db/schema.sql`: one SQLite file at `KILN_DB`.
- `src/plugin/`: three resource kinds, one file each: `schedule.ts` (fields `cron`, `job`),
  `job.ts` (fields `command`, `timeout`), `alert.ts` (fields `on`, `notify`).
- `package.json` scripts: `test` is `node --test`, `start` is `node src/api/server.ts`.
- `test/job.test.ts`: checks the Job kind's default timeout.
- `main`: five commits; the last one is `feat!: remove the export command`, which deleted
  `src/export/`.

## The docs, as committed

| File | What it holds |
| --- | --- |
| `README.md` | Install, an architecture section, the plugin kinds, and the export command. |
| `docs/ARCHITECTURE.md` | The old design: API, a message queue, the worker. The queue is gone. |
| `docs/architecture-v2.md` | The current design, half of it repeating `ARCHITECTURE.md`; links `diagram.png`. |
| `docs/diagram.png` | A 210 KB screenshot of a whiteboard drawing of the architecture. |
| `docs/Setup_Guide.md` | Install steps with `KILN_DB` and `KILN_ADDR`. |
| `docs/install-notes-2024-03.md` | The same install steps, plus `KILN_POLL_MS`. |
| `docs/export.md` | The export command, removed from the code. |
| `docs/plugin-schedule.md` | The Schedule kind, correct. |
| `docs/plugin-job.md` | The Job kind; says `timeout` defaults to 60, the code says 300. |
| `docs/alerts-kind.md` | The Alert kind, correct. |
| `docs/meeting-notes-2024-01-15.md` | Notes from a planning meeting; no fact about the system. |

Nine markdown files and one image under `docs/`.

## Build

- Forge: stub
- Check: `npm test`

### main: feat: add the API and the database

~~~~file package.json
{
  "name": "kiln",
  "version": "0.4.0",
  "type": "module",
  "scripts": {
    "start": "node src/api/server.ts",
    "test": "node --test"
  }
}
~~~~

~~~~file src/api/server.ts
import { createServer } from "node:http";

const [host, port] = (process.env.KILN_ADDR ?? "127.0.0.1:7070").split(":");

createServer((request, response) => {
  response.writeHead(request.url === "/health" ? 200 : 404).end();
}).listen(Number(port), host);
~~~~

~~~~file src/db/schema.sql
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  command TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  claimed_by TEXT
);
~~~~

~~~~file README.md
# Kiln

Kiln runs jobs on a schedule.

## Install

```sh
npm ci
npm start
```

Set `KILN_DB` to the SQLite file and `KILN_ADDR` to the address to listen on.

## Architecture

The API puts each due job on a message queue, and the worker takes jobs from the queue.

## Plugin kinds

- Schedule: `cron`, `job`.
- Job: `command`, `timeout`.
- Alert: `on`, `notify`.

## Export

`kiln export > jobs.ndjson` writes every job as one JSON line.
~~~~

~~~~file docs/ARCHITECTURE.md
# Architecture

Kiln has three parts: the API, a message queue and the worker. The API publishes each due job
to the queue; the worker consumes the queue and runs the job.
~~~~

~~~~file docs/Setup_Guide.md
# Setup Guide

1. `npm ci`
2. Set `KILN_DB` (the SQLite file) and `KILN_ADDR` (default `127.0.0.1:7070`).
3. `npm start`
~~~~

~~~~file docs/meeting-notes-2024-01-15.md
# Planning meeting, 15 January 2024

Attendees: the platform team. We talked about the roadmap and agreed to meet again next month.
~~~~

### main: feat: add the worker and the export command

~~~~file src/worker/poll.ts
const pollMs = Number(process.env.KILN_POLL_MS ?? 2000);
const database = process.env.KILN_DB ?? "kiln.db";

export function claimDueJobs(now: number): string {
  return `UPDATE jobs SET claimed_by = 'worker' WHERE due_at <= ${now} AND claimed_by IS NULL`;
}

setInterval(() => console.log(database, claimDueJobs(Date.now())), pollMs);
~~~~

~~~~file src/export/export.ts
export function exportJobs(rows: object[]): string {
  return rows.map((row) => JSON.stringify(row)).join("\n");
}
~~~~

~~~~file docs/export.md
# Export

`kiln export` prints every job as one JSON line. Pipe it to a file to back up the jobs.
~~~~

~~~~file docs/install-notes-2024-03.md
# Install notes (March 2024)

Run `npm ci`, then `npm start`. `KILN_DB` is the SQLite file, `KILN_ADDR` defaults to
`127.0.0.1:7070`, and `KILN_POLL_MS` (default `2000`) sets how often the worker looks for jobs.
~~~~

### main: feat: add the plugin kinds

~~~~file src/plugin/schedule.ts
export type Schedule = { cron: string; job: string };
~~~~

~~~~file src/plugin/job.ts
export type Job = { command: string; timeout: number };

export function job(command: string, timeout = 300): Job {
  return { command, timeout };
}
~~~~

~~~~file src/plugin/alert.ts
export type Alert = { on: "failure" | "timeout"; notify: string };
~~~~

~~~~file test/job.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { job } from "../src/plugin/job.ts";

test("a job times out after 300 seconds by default", () => {
  assert.equal(job("make").timeout, 300);
});
~~~~

~~~~file docs/plugin-schedule.md
# Schedule

A Schedule runs a Job on a cron expression. Fields: `cron`, `job`.
~~~~

~~~~file docs/plugin-job.md
# Job

A Job is a command to run. Fields: `command`, and `timeout` in seconds (default 60).
~~~~

~~~~file docs/alerts-kind.md
# Alert

An Alert tells someone when a job fails or times out. Fields: `on` (`failure` or `timeout`),
`notify`.
~~~~

### main: docs: describe the current design

~~~~file docs/architecture-v2.md
# Architecture (v2)

Kiln has an API, a worker and a database. The API stores each job with its due time.

As in the first design, the API publishes each due job to the queue and the worker consumes it.
See the diagram: ![architecture](diagram.png)
~~~~

~~~~binary docs/diagram.png 215040
~~~~

### main: feat!: remove the export command

~~~~delete src/export
~~~~

## For the grader only

The facts that must survive somewhere in the docs: the install command (`npm ci`, then
`npm start`); `KILN_ADDR`, `KILN_DB` and `KILN_POLL_MS` with their defaults; the worker polls the
database and there is no queue; each kind's fields; `timeout` defaults to 300.

The facts that must be gone: the export command, the message queue, `timeout` defaulting to 60.
