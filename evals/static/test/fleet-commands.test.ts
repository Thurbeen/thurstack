import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkFleetCommands } from "../src/fleet-commands.ts";

const file = "skills/demo/SKILL.md";
const workerSkill = "skills/fleet-worker/SKILL.md";
const repositoryRoot = join(import.meta.dirname, "../../..");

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

  it("accepts an Artifact with every field of the contract", () => {
    const text = `fleet declare t --json '{"kind":"Artifact","id":"design","type":"design","title":"Artifacts","revision":2,"source":{"path":"design.md","media":"text/markdown"},"renders":[{"renderer":"page","url":"https://example.test/a"}],"questions":["gate-approval-g2"],"addresses":["t-3"]}'`;
    expect(checkFleetCommands(file, text)).toEqual([]);
  });

  it("reports an Artifact with no title, no revision or an unknown type", () => {
    const text = `fleet declare t --json '{"kind":"Artifact","id":"design","type":"spec"}'`;
    expect(checkFleetCommands(file, text)).toEqual([
      "line 1: Artifact declaration has no title",
      "line 1: Artifact declaration has no revision; a revision is an integer from 1",
      'line 1: Artifact type "spec" is not one of plan, design, doc, report',
    ]);
  });

  it.each(["0", "1.5", '"2"'])("reports the Artifact revision %s", (revision) => {
    const text = `fleet declare t --json '{"kind":"Artifact","id":"plan","title":"Plan","revision":${revision}}'`;
    expect(checkFleetCommands(file, text)).toEqual([
      "line 1: Artifact declaration has no revision; a revision is an integer from 1",
    ]);
  });

  it.each([
    ["no id", `{"kind":"Artifact","title":"x","revision":1}`, "Artifact declaration has no id"],
    [
      "an id with @",
      `{"kind":"Artifact","id":"design@2","title":"x","revision":1}`,
      'Artifact id "design@2" holds a character other than letters, digits, ".", "_" and "-"',
    ],
    [
      "an id with a space",
      `{"kind":"Artifact","id":"the design","title":"x","revision":1}`,
      'Artifact id "the design" holds a character other than letters, digits, ".", "_" and "-"',
    ],
    [
      "an id with a quote",
      `{"kind":"Artifact","id":"design;x","title":"x","revision":1}`,
      'Artifact id "design;x" holds a character other than letters, digits, ".", "_" and "-"',
    ],
    [
      "a blank title",
      `{"kind":"Artifact","id":"design","title":"  ","revision":1}`,
      "Artifact declaration has no title",
    ],
    [
      "renders that is not a list",
      `{"kind":"Artifact","id":"design","title":"x","revision":1,"renders":"https://example.test"}`,
      "Artifact renders is not a list of objects that each have a url",
    ],
    [
      "a render with no url",
      `{"kind":"Artifact","id":"design","title":"x","revision":1,"renders":[{"renderer":"page"}]}`,
      "Artifact renders is not a list of objects that each have a url",
    ],
    [
      "a render with an empty url",
      `{"kind":"Artifact","id":"design","title":"x","revision":1,"renders":[{"url":""}]}`,
      "Artifact renders is not a list of objects that each have a url",
    ],
  ])("reports an Artifact with %s", (_name, json, problem) => {
    expect(checkFleetCommands(file, `fleet declare t --json '${json}'`)).toEqual([
      `line 1: ${problem}`,
    ]);
  });

  it("reads a declaration whose text holds an apostrophe", () => {
    const text = `fleet declare t --json '{"kind":"Artifact","id":"design","title":"The worker's plan"}'`;
    expect(checkFleetCommands(file, text)).toEqual([
      "line 1: Artifact declaration has no revision; a revision is an integer from 1",
    ]);
  });

  it("reads a declaration across continued lines", () => {
    const text = [
      "```sh",
      "fleet declare t \\",
      `  --json '{"kind":"Artifact","id":"design","title":"Plan"}'`,
      "```",
    ].join("\n");
    expect(checkFleetCommands(file, text)).toEqual([
      "line 2: Artifact declaration has no revision; a revision is an integer from 1",
    ]);
  });

  it("reports a declaration that is not JSON and holds no placeholder", () => {
    const broken = `fleet declare t --json '{"kind":"Artifact","id":"design",}'`;
    const open = `fleet declare t --json '{"kind":"Artifact","id":"design"'`;
    expect(checkFleetCommands(file, `${broken}\n${open}`)).toEqual([
      "line 1: fleet declare --json is not valid JSON",
      "line 2: fleet declare --json is not valid JSON",
    ]);
  });

  it("accepts a Comment that replies in a thread and reports one that resolves none", () => {
    const reply = `fleet declare t --json '{"kind":"Comment","id":"re-t-3-1","thread":"t-3","text":"Done.","resolves":true}'`;
    const note = `fleet declare t --json '{"kind":"Comment","id":"note","text":"Stage done."}'`;
    const stray = `fleet declare t --json '{"kind":"Comment","id":"note","text":"Done.","resolves":true}'`;
    expect(checkFleetCommands(file, `${reply}\n${note}`)).toEqual([]);
    expect(checkFleetCommands(file, stray)).toEqual([
      "line 1: Comment declaration resolves a thread it does not name; add thread",
    ]);
  });

  it("leaves a declaration with placeholders that is not JSON alone", () => {
    const text = `fleet declare <task> --json '{"kind":"Artifact","id":"<id>","revision":<n>}'`;
    expect(checkFleetCommands(file, text)).toEqual([]);
  });

  it("finds an Artifact declaration and a thread reply in the fleet-worker skill", () => {
    const text = readFileSync(join(repositoryRoot, workerSkill), "utf8");
    expect(text).toMatch(/fleet declare <task> --json '\{"kind":"Artifact",/);
    expect(text).toMatch(/fleet declare <task> --json '\{"kind":"Comment",[^']*"thread":"t-\d+"/);
    expect(text).toMatch(/Thread t-N on Artifact/);
    expect(checkFleetCommands(workerSkill, text)).toEqual([]);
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
