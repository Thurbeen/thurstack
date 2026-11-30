# Evals and checks

The static checks below run on every commit, in CI too. The routing cases in
[evals/routing.md](../evals/routing.md) and the scenarios in [evals/scenarios](../evals/scenarios)
run through the [eval playbook](../skills/thurstack/playbooks/eval.md).

## Static checks

`pnpm static` runs the static tier of the evals on every commit, in CI too:

- `SKILL.md` frontmatter follows the Agent Skills spec: the name matches its directory and the
  name format, the description is 1-1024 characters, and no field outside the spec appears.
- Relative links in markdown resolve, and links inside a skill stay inside that skill.
- The vocabulary rule: no vendor name outside the allowlisted folders. The vendor list and the
  allowlist live in [`evals/static/vocabulary.json`](../evals/static/vocabulary.json).
- Every playbook's frontmatter matches the schema; its stage ids, gates and `on_reject` targets
  agree; every person gate names an approval class; every stage has a body section; and every
  skill a stage names exists under `skills/` or is listed in
  [`evals/static/pending-skills.json`](../evals/static/pending-skills.json), the skills a later pull
  request adds. A pending skill that exists is reported, so the list only shrinks.
- No word from unslop's [word list](../skills/unslop/references/words.md) appears in the skills,
  `docs/`, the README or `AGENTS.md`, outside code.
- Every `fleet result` command names a Fleet outcome (`shipped`, `stuck`, `failed`,
  `not-applicable`) and a `--generation`, and every declared Question id has the form
  `gate-<gate id>-g<generation>`.
- The docs rules of the [docs skill](../skills/docs/SKILL.md): every name under `docs/` is
  lowercase kebab-case with no version or date (a folder's `README.md` aside); every SVG
  parses as XML, has a `viewBox` and a `prefers-color-scheme` rule, and embeds no raster over
  4 KB; every SVG under `docs/` is linked from a markdown file.
- The example ad-hoc playbooks under `skills/figure-it-out/references/playbooks/` pass the same
  playbook checks. `node evals/static/src/cli.ts --playbook <file>` checks any one playbook, for
  example one figure-it-out wrote.
- A `verify-*` skill, in any `skills/` folder, has the six sections and `features/README.md`;
  each of its feature files, and each file of the feature-map example, has the four sections
  in order.

```sh
pnpm install
pnpm check        # type-check, format, static checks, tests
```

Node 22.20 or later and pnpm are required.
