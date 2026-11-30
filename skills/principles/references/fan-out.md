# fan-out

**Rule.** Split work into units and pick the tier per unit.

- Short units that finish inside the session go to the harness's own subagents. A unit that
  writes code gets its own worktree, and a fresh subagent reviews each unit. Without subagents,
  run the units one after another.
- Units that need their own change, their own questions, or that outlive the session become
  Fleet child Tasks. The parent subscribes to their results and reads each child's change from
  what it declared. The fleet-worker skill has the commands.
- One change set across several repositories is one Task with several workspaces, not a fan-out.

**Why.** In-session subagents are cheap and fast; child Tasks survive restarts and can wait for
people. Using the wrong tier either loses work or wastes it.

**Check.** Each unit's tier is chosen for a stated reason, and no unit writes to another unit's
worktree.
