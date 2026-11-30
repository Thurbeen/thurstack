import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkRepository } from "../src/check.ts";
import { skillFile, writeRepository } from "./fixture.ts";

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const cli = join(repositoryRoot, "evals/static/src/cli.ts");

const brokenRepository = {
  "README.md": "[skills](skills/missing.md)\n",
  "skills/good/SKILL.md": skillFile("name: good\ndescription: Fine."),
  "skills/bad/SKILL.md": skillFile(
    "name: wrong\ndescription: Opens a GitHub pull request.\nversion: 2",
    "See [rule](references/none.md).\n",
  ),
  "skills/empty/notes.md": "",
  "docs/notes.md": "We leverage caches.\n",
  "docs/worker.md": "Run `fleet result t --generation 1 --outcome done`.\n",
  "skills/figure-it-out/SKILL.md": skillFile("name: figure-it-out\ndescription: Plans."),
  "skills/figure-it-out/references/playbooks/speed-up.md": [
    "---",
    "name: speed-up",
    "group: misc",
    "when: a demo",
    "stages: [{id: measure}]",
    "done_when: [faster]",
    "---",
    "",
    "## measure",
    "",
  ].join("\n"),
  "skills/good/references/forge/github.md": "Use GitHub here.\n",
  "skills/publish/SKILL.md": skillFile("name: publish\ndescription: Ships."),
  "evals/static/pending-skills.json": '["publish"]\n',
  "skills/thurstack/SKILL.md": skillFile("name: thurstack\ndescription: Routes."),
  "evals/routing.md": [
    "## good",
    "",
    "| Id | Brief | Target | Trigger | Instead |",
    "| --- | --- | --- | --- | --- |",
    "| a | Do it. | `skill:good` | maybe | |",
    "| b | Do it. | `skill:gone` | yes | |",
    "| c | Do it. | `skill:good` | no | `playbook:demo` stage `deploy` |",
    "",
  ].join("\n"),
  "evals/scenarios/lost.md": [
    "# Scenario: lost",
    "",
    "## Fixture",
    "",
    "[missing](../fixtures/missing.md)",
    "",
    "## Brief",
    "",
    "> Do it.",
    "",
    "## Expected",
    "",
    "- Done.",
    "",
    "## Rubric",
    "",
    "| Item | Passes when | Evidence |",
    "| --- | --- | --- |",
    "| Done | it is | the log |",
    "",
    "## Baseline",
    "",
    "Without thurstack.",
    "",
  ].join("\n"),
  "evals/scenarios/vague.md": "# Scenario: vague\n\n## Fixture\n\nA repository.\n",
  "evals/fixtures/prose.md": "# Fixture: prose\n\nWords.\n",
  "skills/thurstack/playbooks/demo.md": [
    "---",
    "name: demo",
    "group: deliver",
    "when: a demo",
    "stages:",
    "  - {id: build, skill: good}",
    "  - {id: ship, skill: missing}",
    "done_when: [shipped]",
    "---",
    "",
    "## build",
    "",
    "## ship",
    "",
  ].join("\n"),
};

describe("checkRepository", () => {
  it("passes on this repository", () => {
    expect(checkRepository(repositoryRoot)).toEqual([]);
  });

  it("reports every rule a broken repository breaks", () => {
    const root = writeRepository(brokenRepository);
    expect(checkRepository(root)).toEqual(
      [
        { file: "README.md", message: "link target skills/missing.md does not exist" },
        { file: "skills/bad/SKILL.md", message: 'name "wrong" must match its directory "bad"' },
        { file: "skills/bad/SKILL.md", message: 'field "version" is not in the Agent Skills spec' },
        { file: "skills/bad/SKILL.md", message: "link target references/none.md does not exist" },
        {
          file: "skills/bad/SKILL.md",
          message: 'line 3: names the forge vendor "GitHub"; name the port instead',
        },
        { file: "skills/empty", message: "skill directory has no SKILL.md" },
        {
          file: "docs/notes.md",
          message: 'line 1: "leverage" is on the unslop word list (plain-words); write "use"',
        },
        {
          file: "docs/worker.md",
          message:
            'line 1: fleet result outcome "done" is not one of shipped, stuck, failed, not-applicable',
        },
        {
          file: "skills/figure-it-out/references/playbooks/speed-up.md",
          message: "/group must be equal to one of the allowed values: deliver, operate",
        },
        {
          file: "evals/static/pending-skills.json",
          message: 'skill "publish" exists under skills/; remove it from the pending list',
        },
        {
          file: "skills/thurstack/playbooks/demo.md",
          message: 'stage "ship" names skill "missing", which is neither under skills/ nor pending',
        },
        { file: "evals/routing.md", message: 'line 5: case "a": trigger "maybe" is not yes or no' },
        { file: "evals/routing.md", message: 'case "b": skill "gone" does not exist' },
        {
          file: "evals/routing.md",
          message: 'case "c": playbook "demo" has no stage "deploy"',
        },
        {
          file: "evals/scenarios/lost.md",
          message: "link target ../fixtures/missing.md does not exist",
        },
        { file: "evals/scenarios/lost.md", message: 'fixture "missing" is not in evals/fixtures/' },
        { file: "evals/scenarios/vague.md", message: "no Expected section" },
        { file: "evals/scenarios/vague.md", message: "no Rubric section" },
        { file: "evals/scenarios/vague.md", message: "no Baseline section" },
        {
          file: "evals/scenarios/vague.md",
          message: "the Fixture section links no fixture and has no Manual: line",
        },
        { file: "evals/scenarios/vague.md", message: "no Brief or Runs section" },
        {
          file: "evals/fixtures/prose.md",
          message: "no Build or Input section: the runner cannot build it",
        },
      ].sort((left, right) => (left.file < right.file ? -1 : 1)),
    );
  });
});

describe("the static check command", () => {
  it("exits 0 on this repository", () => {
    expect(execFileSync("node", [cli, repositoryRoot], { encoding: "utf8" })).toMatch(
      /static checks passed/,
    );
  });

  it("exits 1 and lists the problems on a broken repository", () => {
    const result = spawnSync("node", [cli, writeRepository(brokenRepository)], {
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("skills/empty: skill directory has no SKILL.md");
    expect(result.stderr).toMatch(/22 problems/);
  });
});

const adHocPlaybook = [
  "---",
  "name: speed-up-start",
  "group: deliver",
  "when: start-up is too slow",
  "stages:",
  "  - {id: baseline}",
  "  - {id: units, skill: build, then: publish}",
  "fanout: {units: subagents}",
  "done_when: [start-up under 300 ms on the reference machine]",
  "---",
  "",
  "## baseline",
  "",
  "## units",
  "",
].join("\n");

describe("the playbook check command", () => {
  it("accepts an ad-hoc playbook that follows the contract", () => {
    const root = writeRepository({ "speed-up-start.md": adHocPlaybook });
    const result = spawnSync("node", [cli, "--playbook", join(root, "speed-up-start.md")], {
      encoding: "utf8",
    });
    expect(result.stderr).toBe("");
    expect(result.stdout).toMatch(/playbook passed/);
    expect(result.status).toBe(0);
  });

  it("lists what an ad-hoc playbook breaks and exits 1", () => {
    const root = writeRepository({
      "slow.md": adHocPlaybook.replace("skill: build", "skill: tune"),
    });
    const result = spawnSync("node", [cli, "--playbook", join(root, "slow.md")], {
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('name "speed-up-start" must match its file name "slow"');
    expect(result.stderr).toContain(
      'stage "units" names skill "tune", which is neither under skills/ nor pending',
    );
  });
});
