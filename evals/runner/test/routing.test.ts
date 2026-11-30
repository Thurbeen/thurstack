import { describe, expect, it } from "vitest";
import { expectedPick, parseRouting } from "../src/routing.ts";

const header = "| Id | Brief | Target | Trigger | Instead |\n| --- | --- | --- | --- | --- |";

function routing(...rows: string[]): string {
  return ["# Routing cases", "", "Intro.", "", "## publish", "", header, ...rows, ""].join("\n");
}

describe("parseRouting", () => {
  it("reads each row as a case of its section", () => {
    const { cases, problems } = parseRouting(
      routing(
        "| pub-push | Push my branch. | `skill:publish` | yes | |",
        "| pub-build | Add a flag \\| and ship. | `skill:publish` | no | `playbook:feature` |",
        "| pub-pre | Use the thurstack skill. | `skill:publish` | no | `playbook:feature` stage `build`, with publish as its `then:` |",
      ),
    );
    expect(problems).toEqual([]);
    expect(cases).toEqual([
      {
        id: "pub-push",
        group: "publish",
        brief: "Push my branch.",
        target: { kind: "skill", name: "publish" },
        trigger: true,
      },
      {
        id: "pub-build",
        group: "publish",
        brief: "Add a flag | and ship.",
        target: { kind: "skill", name: "publish" },
        trigger: false,
        instead: { kind: "playbook", name: "feature" },
      },
      {
        id: "pub-pre",
        group: "publish",
        brief: "Use the thurstack skill.",
        target: { kind: "skill", name: "publish" },
        trigger: false,
        instead: { kind: "playbook", name: "feature", stage: "build" },
      },
    ]);
  });

  it("reads a stage on the target", () => {
    const { cases } = parseRouting(
      routing("| rev-pre | Review it. | `playbook:review` stage `review` | yes | |"),
    );
    expect(cases[0]?.target).toEqual({ kind: "playbook", name: "review", stage: "review" });
  });

  it("names every broken row", () => {
    const { cases, problems } = parseRouting(
      routing(
        "| ok | Brief. | `skill:publish` | yes | |",
        "| a | Brief. | publish | yes | |",
        "| b | Brief. | `skill:publish` | maybe | |",
        "| c | Brief. | `skill:publish` | no | |",
        "| d | Brief. | `skill:publish` | yes | `playbook:feature` |",
        "| ok | Brief. | `skill:publish` | yes | |",
        "| e | | `skill:publish` | yes | |",
        "| f | Brief. | `tool:x` | yes | |",
      ),
    );
    expect(cases.map((c) => c.id)).toEqual(["ok"]);
    expect(problems).toEqual([
      'line 10: case "a": target "publish" is not `playbook:<name>` or `skill:<name>`',
      'line 11: case "b": trigger "maybe" is not yes or no',
      'line 12: case "c": trigger no needs an instead',
      'line 13: case "d": trigger yes takes no instead',
      'line 14: case "ok": id is already used',
      'line 15: case "e": brief is empty',
      'line 16: case "f": target "`tool:x`" is not `playbook:<name>` or `skill:<name>`',
    ]);
  });

  it("refuses a table without the case columns", () => {
    const { problems } = parseRouting("## publish\n\n| Id | Brief |\n| --- | --- |\n| a | b |\n");
    expect(problems).toEqual([
      "line 3: table needs the columns Id, Brief, Target, Trigger, Instead; it has Id, Brief",
    ]);
  });

  it("refuses a file with no case", () => {
    expect(parseRouting("# Routing cases\n").problems).toEqual(["no routing case found"]);
  });
});

describe("expectedPick", () => {
  it("is the target when it must trigger and the instead when it must not", () => {
    const [yes, no] = parseRouting(
      routing(
        "| a | A. | `skill:publish` | yes | |",
        "| b | B. | `skill:publish` | no | `playbook:feature` stage `build` |",
      ),
    ).cases;
    expect(expectedPick(yes!)).toEqual({ kind: "skill", name: "publish" });
    expect(expectedPick(no!)).toEqual({ kind: "playbook", name: "feature", stage: "build" });
  });
});
