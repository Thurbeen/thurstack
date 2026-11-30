# idempotent-steps

**Rule.** Every step can run again after a crash, a restart or a repeated message and end in the
same state as one run. Read what exists before acting, act only on the difference, and reuse
what an earlier run left:

| Before | Look for | Then |
| --- | --- | --- |
| creating a branch | the branch, locally and on the remote | check it out and continue on it |
| opening a change | an open change from this branch | update it; never open a second |
| posting a comment, reply or summary | your marked post that already answers the same note or head | edit it, or post nothing |
| declaring to Fleet | the id in `status.declared` | skip it; a Question answered in `status.answered` is acted on, not asked again |
| labelling, tagging, releasing | the label, the tag, the release | leave it as it is |
| starting a child Task | the child's name (`fleet apply --create-only` refuses a taken one) | read its status instead |

Give everything a step creates a stable key that the next run can find: the branch name, the
declaration id, the Question id `gate-<gate id>-g<generation>`, the child name
`<parent>-<unit>`, the worker mark. Never a timestamp or a random suffix.

**Why.** Fleet revives a lost session and
repeats the brief to it in a catch-up note; a child's result can arrive both as a relay and as
a Board event; a person may send the same request twice. A step that assumes it runs once opens
a second change, posts the same comment twice or asks a person again.

**Check.**

- Run each step twice in a row: the second run changes nothing and posts nothing.
- Stop the session at any step and resume it: it continues from what exists, with no
  duplicate.
- Every created thing is found by a key the step can rebuild from the brief and the
  generation.
