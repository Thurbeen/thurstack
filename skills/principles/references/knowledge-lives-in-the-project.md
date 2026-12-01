# knowledge-lives-in-the-project

**Rule.** thurstack defines contracts: the inputs, outputs and verdicts of each stage. The
know-how that depends on the project lives in the project: review dimensions, signals,
objectives and baselines, severity policy, runbooks, test kinds, doc style, how to launch and
drive the app. A stage that needs it looks for the project's own skill or agent first, and
uses it. Without one, the stage does the generic minimum its contract names and declares a
Finding that suggests the project add one.

```text
stage needs project know-how ─► project skill or agent? ─ yes ─► use it, fill the contract
                                                         └ no ──► generic minimum + Finding
```

- **Where to look.** The repository's agent and contributing guides, its skill folders and its
  agent definitions (see build's skill folders reference), the docs they point to. Pick the one
  whose description matches the work, and record the choice as a ruling.
- **The Finding** has the stable id `know-how-<kind>` (`know-how-review`, `know-how-signals`),
  and names the know-how that was missing, what the generic minimum could not check, and the
  stage that asked. Declare it once per Task, and not at all when the tracker already holds an
  open ticket for the same gap (`idempotent-steps`).
- **thurstack adds no project content.** It never writes a project's skill, agent, policy or
  style on its own initiative. When the team asks for one, that is a feature on the project,
  built and reviewed like any other change.

**Why.** Severity, signals, test kinds and review checks differ from one project to the next.
A shared skill that guesses them is wrong for most projects and hides the gap; one the
project owns is right for it, reviewed by the people who know it, and changes with it.

**Check.**

- No thurstack skill or playbook states a project's thresholds, dimensions, test kinds or
  style; it names the contract and where the project's own answer comes from.
- Each stage that ran without project know-how says so in its result and has declared the
  Finding.
