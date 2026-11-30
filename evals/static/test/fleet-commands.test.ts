import { describe, expect, it } from "vitest";
import { checkFleetCommands } from "../src/fleet-commands.ts";

const file = "skills/demo/SKILL.md";

describe("checkFleetCommands", () => {
  it("accepts a result with a valid outcome and a generation", () => {
    const text = "```sh\nfleet result <task> --generation <n> --outcome shipped\n```\n";
    expect(checkFleetCommands(file, text)).toEqual([]);
  });

  it.each(["shipped", "stuck", "failed", "not-applicable", "<outcome>"])(
    "accepts the outcome %s",
    (outcome) => {
      const text = `fleet result t --generation 2 --outcome ${outcome}`;
      expect(checkFleetCommands(file, text)).toEqual([]);
    },
  );

  it("reports an outcome Fleet does not know", () => {
    const text = "intro\n`fleet result t --generation 1 --outcome done`\n";
    expect(checkFleetCommands(file, text)).toEqual([
      'line 2: fleet result outcome "done" is not one of shipped, stuck, failed, not-applicable',
    ]);
  });

  it("reads a result command across continued lines", () => {
    const text = [
      "```sh",
      "fleet result t --generation 3 \\",
      "  --output verdict='\"verified\"' \\",
      "  --outcome success",
      "```",
    ].join("\n");
    expect(checkFleetCommands(file, text)).toEqual([
      'line 2: fleet result outcome "success" is not one of shipped, stuck, failed, not-applicable',
    ]);
  });

  it("reports a result command with no generation", () => {
    expect(checkFleetCommands(file, "fleet result t --outcome shipped")).toEqual([
      "line 1: fleet result names no --generation; a result must name the brief's generation",
    ]);
  });

  it("leaves a prose mention of fleet result alone", () => {
    expect(checkFleetCommands(file, "Record it with `fleet result`.")).toEqual([]);
  });

  it("accepts a gate Question id and reports any other Question id", () => {
    const good = `fleet declare t --json '{"kind":"Question","id":"gate-scope-g1","text":"?"}'`;
    const placeholder = `{"kind":"Question","id":"gate-<gate id>-g<generation>","text":"?"}`;
    const bad = `fleet declare t --json '{"kind":"Question","id":"q1","text":"?"}'`;
    expect(checkFleetCommands(file, `${good}\n${placeholder}`)).toEqual([]);
    expect(checkFleetCommands(file, bad)).toEqual([
      'line 1: Question id "q1" must be gate-<gate id>-g<generation>',
    ]);
  });

  it("scans skills, docs, evals and the README only", () => {
    const text = "fleet result t --generation 1 --outcome done";
    for (const scanned of ["skills/a/SKILL.md", "docs/x.md", "evals/scenarios/a.md", "README.md"]) {
      expect(checkFleetCommands(scanned, text)).toHaveLength(1);
    }
    for (const skipped of ["evals/static/src/x.ts", "skills/a/run.sh", "CHANGELOG.md"]) {
      expect(checkFleetCommands(skipped, text)).toEqual([]);
    }
  });
});
