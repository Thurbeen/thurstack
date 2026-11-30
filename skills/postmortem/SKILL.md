---
name: postmortem
description: >-
  Writes a blameless postmortem from an incident's timeline, diagnosis and changes, and turns
  each follow-up action into a declared Finding that becomes a ticket. Use when an incident is
  resolved, or when someone asks for a write-up of what went wrong and what to change.
license: MIT
---

# Postmortem

Learn from the incident without blaming anyone.

## Where it goes

Where the team already keeps postmortems: a folder in a repository (as a reviewed change), or
the place the settings name. With neither, declare it as a Draft in Fleet. The project gets no
new folder by default.

## Content

1. **Summary**: impact on users, duration, severity, in three lines.
2. **Timeline**: from the first bad data point to resolution, with timestamps and sources.
3. **Root cause** and the contributing factors, from the diagnosis.
4. **What went well, what did not**, about systems and process, never people.
5. **Actions**: each one specific, with its owner team and the risk it removes. No action
   without a reason.

Run the unslop skill on the write-up, then declare each action as a Finding; the plugin files
each as a ticket.

## Outputs

| Output | Content |
| --- | --- |
| `docPath` | Where the postmortem lives. |
| `actions` | Each action with the Finding id it was declared as. |

Principles: `report-faithfully`, `root-cause`, `diagram-first`, `no-estimates`.
