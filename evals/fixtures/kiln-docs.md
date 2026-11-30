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
- `main`: five commits; the last one is `feat!: remove the export command`, which deleted
  `src/export/`.

## The docs, as committed

| File | What it holds |
| --- | --- |
| `README.md` | 180 lines: install, an architecture section, the plugin kinds, and the export command. |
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

Ten markdown files and one image under `docs/`.

## For the grader only

The facts that must survive somewhere in the docs: the install command (`npm ci`, then
`npm start`); `KILN_ADDR`, `KILN_DB` and `KILN_POLL_MS` with their defaults; the worker polls the
database and there is no queue; each kind's fields; `timeout` defaults to 300.

The facts that must be gone: the export command, the message queue, `timeout` defaulting to 60.
