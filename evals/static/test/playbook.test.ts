import { describe, expect, it } from "vitest";
import { checkPlaybook, type PlaybookContext } from "../src/playbook.ts";

const context: PlaybookContext = {
  skills: new Set(["refine", "build"]),
  pendingSkills: new Set(["publish", "review"]),
  playbooks: new Set(["demo", "release"]),
};

const validFrontmatter = `name: demo
group: deliver
when: a demo is needed
stages:
  - id: refine
    skill: refine
    outputs: {plan: object!, rulings: array}
  - id: build
    skill: build
    then: publish
    outputs: {changeUrl: string!}
  - id: review
    skill: review
    mode: inline
  - id: learn
    skill: build#learn
    mode: inline
  - id: release
    playbook: release
gates:
  - id: scope
    after: refine
    when: a refine Question falls in a gated approval class
    approval: [irreversible-user-visible, contradicts-instruction]
    options: [approve, revise, drop]
    on_reject: {revise: refine, drop: end}
  - id: merge
    after: learn
    by: forge
fanout: {explore: subagents, units: child-tasks}
done_when: [merged, release check healthy]`;

const validBody = ["refine", "build", "review", "learn", "release"]
  .map((id) => `## ${id}\n\nProse.\n`)
  .join("\n");

function playbook(frontmatter = validFrontmatter, body = validBody): string {
  return `---\n${frontmatter}\n---\n\n# Demo\n\n${body}`;
}

function check(text: string, file = "skills/thurstack/playbooks/demo.md"): string[] {
  return checkPlaybook(file, text, context);
}

describe("checkPlaybook", () => {
  it("accepts a playbook that follows the contract", () => {
    expect(check(playbook())).toEqual([]);
  });

  it("rejects a file without frontmatter", () => {
    expect(check("# Demo\n")).toEqual([
      "playbook must start with a YAML frontmatter block between --- lines",
    ]);
  });

  it("requires the name to match the file name", () => {
    expect(check(playbook(), "skills/thurstack/playbooks/other.md")).toEqual([
      'name "demo" must match its file name "other"',
    ]);
  });

  it("reports schema violations with their path", () => {
    const frontmatter = validFrontmatter
      .replace("group: deliver", "group: misc")
      .replace("changeUrl: string!", "changeUrl: text!")
      .replace("mode: inline\n  - id: learn", "mode: later\n  - id: learn");
    expect(check(playbook(frontmatter))).toEqual([
      "/group must be equal to one of the allowed values: deliver, operate",
      '/stages/1/outputs/changeUrl must match pattern "^(string|number|boolean|array|object)!?$"',
      "/stages/2/mode must be equal to one of the allowed values: inline, task, off",
    ]);
  });

  it("rejects a stage that names both a skill and a playbook", () => {
    const frontmatter = validFrontmatter.replace(
      "playbook: release",
      "playbook: release\n    skill: build",
    );
    expect(check(playbook(frontmatter))).toEqual([
      "/stages/4 must not name both a skill and a playbook",
    ]);
  });

  it("requires options on a gate a person answers, and none on a forge gate", () => {
    const frontmatter = validFrontmatter
      .replace("    approval: [irreversible-user-visible, contradicts-instruction]\n", "")
      .replace("    options: [approve, revise, drop]\n", "")
      .replace("    on_reject: {revise: refine, drop: end}\n", "")
      .replace("by: forge", "by: forge\n    options: [approve, wait]");
    expect(check(playbook(frontmatter))).toEqual([
      "/gates/0 must have required property 'options'",
      "/gates/0 must have required property 'approval'",
      "/gates/1 must not have options: the forge's rules decide",
    ]);
  });

  it("accepts only known approval classes on a gate", () => {
    const frontmatter = validFrontmatter.replace("contradicts-instruction]", "style]");
    expect(check(playbook(frontmatter))).toEqual([
      "/gates/0/approval/1 must be equal to one of the allowed values: release, deploy, delete, archive, spend, permissions, irreversible-user-visible, contradicts-instruction",
    ]);
  });

  it("checks that stages, gates and links between them agree", () => {
    const frontmatter = validFrontmatter
      .replace("id: learn", "id: build")
      .replace("after: refine", "after: plan")
      .replace("{revise: refine, drop: end}", "{revise: draft, approve: end}");
    expect(check(playbook(frontmatter))).toEqual([
      'stage id "build" is used twice',
      'gate "scope" comes after "plan", which is not a stage',
      'gate "scope" sends "revise" to "draft", which is neither a stage nor end',
      'gate "scope" maps "approve" in on_reject, but the first option continues',
      'gate "scope" option "drop" has no on_reject target',
      'gate "merge" comes after "learn", which is not a stage',
    ]);
  });

  it("checks that every named skill and playbook exists", () => {
    const frontmatter = validFrontmatter
      .replace("skill: refine", "skill: clarify")
      .replace("then: publish", "then: ship")
      .replace("playbook: release", "playbook: rollout");
    expect(check(playbook(frontmatter))).toEqual([
      'stage "refine" names skill "clarify", which is neither under skills/ nor pending',
      'stage "build" names skill "ship", which is neither under skills/ nor pending',
      'stage "release" names playbook "rollout", which is not in skills/thurstack/playbooks/',
    ]);
  });

  it("requires a body section for every stage", () => {
    const body = validBody.replace("## learn", "## lessons");
    expect(check(playbook(validFrontmatter, body))).toEqual([
      'stage "learn" has no "## learn" section in the body',
    ]);
  });
});
