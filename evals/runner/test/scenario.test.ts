import { describe, expect, it } from "vitest";
import { parseScenario } from "../src/scenario.ts";

const rubric = [
  "## Rubric",
  "",
  "Each item passes only with the evidence named.",
  "",
  "| Item | Passes when | Evidence |",
  "| --- | --- | --- |",
  "| Shape | the skill has six sections | the static check |",
  "| No questions | zero Questions \\| none | `fleet status task <id> --json` |",
  "",
  "## Baseline",
  "",
  "The same brief without thurstack.",
  "",
].join("\n");

const briefScenario = [
  "# Scenario: verify on pantry",
  "",
  "## Fixture",
  "",
  "[pantry-app](../fixtures/pantry-app.md), outside Fleet for the session run, and as a Fleet Task",
  "whose brief opens `Use the thurstack skill. Skill: create-verification-skill.` for the Fleet",
  "run. The Task declares the outputs `verdict: string!`, `evidence: array!` and",
  "`changeUrl: string`.",
  "",
  "## Brief",
  "",
  "> Please create a verification",
  "> skill.",
  ">",
  "> Thanks.",
  "",
  "## Expected",
  "",
  "- No Question.",
  "",
  rubric,
].join("\n");

describe("parseScenario", () => {
  it("reads a brief scenario as a session run and a Fleet run", () => {
    const { scenario, problems } = parseScenario("verify", briefScenario);
    expect(problems).toEqual([]);
    expect(scenario).toEqual({
      name: "verify",
      title: "verify on pantry",
      fixture: "pantry-app",
      runs: [
        {
          id: "session",
          brief: "Please create a verification skill.\n\nThanks.",
          outputs: {},
        },
        {
          id: "fleet",
          brief:
            "Use the thurstack skill. Skill: create-verification-skill.\n\n" +
            "Please create a verification skill.\n\nThanks.",
          outputs: {
            verdict: { type: "string", required: true },
            evidence: { type: "array", required: true },
            changeUrl: { type: "string", required: false },
          },
        },
      ],
      rubric: [
        { item: "Shape", passesWhen: "the skill has six sections", evidence: "the static check" },
        {
          item: "No questions",
          passesWhen: "zero Questions | none",
          evidence: "`fleet status task <id> --json`",
        },
      ],
    });
  });

  it("reads a runs table, with a fixture and a setup per run", () => {
    const text = [
      "# Scenario: steps twice",
      "",
      "## Fixture",
      "",
      "[tally-cli](../fixtures/tally-cli.md), outside Fleet.",
      "",
      "## Runs",
      "",
      "| Run | Fixture | Setup | Brief |",
      "| --- | --- | --- | --- |",
      "| restart | [tally-cli](../fixtures/tally-cli.md) | The runner stops the session. | Publish this branch. |",
      "| one-file | [pantry-app](../fixtures/pantry-app.md) | none | What address does pantry listen on? |",
      "",
      "## Expected",
      "",
      "- Once.",
      "",
      rubric,
    ].join("\n");
    const { scenario, problems } = parseScenario("re-run", text);
    expect(problems).toEqual([]);
    expect(scenario?.fixture).toBe("tally-cli");
    expect(scenario?.runs).toEqual([
      {
        id: "restart",
        brief: "Publish this branch.",
        fixture: "tally-cli",
        setup: "The runner stops the session.",
        outputs: {},
      },
      {
        id: "one-file",
        brief: "What address does pantry listen on?",
        fixture: "pantry-app",
        outputs: {},
      },
    ]);
  });

  it("keeps the reason a scenario runs by hand", () => {
    const text = briefScenario.replace(
      "## Brief",
      "Manual: the fixture is a fresh container, which the runner does not build.\n\n## Brief",
    );
    expect(parseScenario("verify", text).scenario?.manual).toBe(
      "the fixture is a fresh container, which the runner does not build.",
    );
  });

  it("names what a broken scenario misses", () => {
    const text = [
      "# Scenario: broken",
      "",
      "## Fixture",
      "",
      "Somewhere.",
      "",
      "## Runs",
      "",
      "| Run | Notes |",
      "| --- | --- |",
      "| a | b |",
      "",
      "## Rubric",
      "",
      "| Item | Passes when |",
      "| --- | --- |",
      "| a | b |",
      "",
    ].join("\n");
    expect(parseScenario("broken", text).problems).toEqual([
      "no Expected section",
      "no Baseline section",
      "the Fixture section links no fixture and has no Manual: line",
      "the Runs table needs the columns Run, Brief; it has Run, Notes",
      "the Rubric table needs the columns Item, Passes when, Evidence; it has Item, Passes when",
    ]);
  });

  it("needs a Brief or a Runs section, not both", () => {
    const both = briefScenario.replace(
      "## Expected",
      "## Runs\n\n| Run | Brief |\n| --- | --- |\n| a | b |\n\n## Expected",
    );
    expect(parseScenario("x", both).problems).toEqual(["has both a Brief and a Runs section"]);
    const neither = briefScenario.replace(/## Brief[\s\S]*?## Expected/, "## Expected");
    expect(parseScenario("x", neither).problems).toEqual(["no Brief or Runs section"]);
  });

  it("refuses a run id used twice and an empty brief", () => {
    const text = briefScenario.replace(
      /## Brief[\s\S]*?## Expected/,
      "## Runs\n\n| Run | Brief |\n| --- | --- |\n| a | b |\n| a | |\n\n## Expected",
    );
    expect(parseScenario("x", text).problems).toEqual([
      'run "a": id is already used',
      'run "a": brief is empty',
    ]);
  });
});
