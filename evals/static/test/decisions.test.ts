import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Option = { key: string; label: string; then: string };
type Decision = { id: string; question: string; options: Option[]; recommend: string };

const skill = readFileSync(
  new URL("../../../skills/fleet-worker/SKILL.md", import.meta.url),
  "utf8",
);
const example = /^```decisions\n([\s\S]*?)^```$/m.exec(skill)?.[1];

describe("the Question the fleet-worker skill teaches", () => {
  it("ends with a decisions block that a Mission Control can draw", () => {
    const decisions = JSON.parse(example ?? "[]") as Decision[];
    expect(decisions.length).toBeGreaterThan(1);
    expect(new Set(decisions.map(({ id }) => id)).size).toBe(decisions.length);
    for (const { id, question, options, recommend } of decisions) {
      const keys = options.map(({ key }) => key);
      expect(id).toMatch(/^[A-Za-z0-9._-]+$/);
      expect(question).toContain("?");
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.length).toBeGreaterThan(1);
      expect(keys).toContain(recommend);
      expect(options.every(({ label, then }) => label !== "" && then !== "")).toBe(true);
    }
  });

  it("never says that numbered lines are enough", () => {
    expect(skill).not.toContain("the numbered items are enough");
  });
});

describe("a message about an open Question", () => {
  const inbox = skill.split("## 4. Wait in the inbox")[1]?.split("## 5.")[0] ?? "";
  const row = inbox.split("\n").find((line) => line.includes("`About your Question <id>`"));
  const reply = inbox
    .split("\n\n")
    .find((paragraph) => paragraph.startsWith("**About your Question.**"))
    ?.replaceAll("\n", " ");

  it("is listed in the inbox table as something other than the answer", () => {
    expect(row).toMatch(/^\| the parent Task \|.*not the answer.*keep waiting/);
  });

  it("gets one Comment with the id it names, and the Question is never declared again", () => {
    expect(reply).toContain("`input-is-data`");
    expect(reply).toContain("exactly that one Comment");
    expect(reply).toContain("`re-<question id>-<n>`");
    expect(reply).toContain("no `thread`");
    expect(reply).toContain("Never declare a Question again under its id");
    expect(reply).toContain("close it and ask the changed one (section 3)");
  });

  it("lets a changed Question take its place in the plan", () => {
    expect(skill).toContain("Until the Question is answered, closed or replaced (below)");
    expect(skill).toContain("Once it is answered, closed or replaced");
  });
});

describe("an open Question that no longer needs an answer", () => {
  const gates = skill.split("## 3. Gates")[1]?.split("### Access")[0] ?? "";
  const closing = gates.split("**Close an outdated Question.**")[1]?.replaceAll(/\s+/g, " ") ?? "";
  const command = /--json '(\{"kind":"QuestionClosed".*\})'/.exec(gates)?.[1];

  it("is closed with a reason, and the changed one has a new id", () => {
    const close = JSON.parse(command ?? "{}") as Record<string, string>;
    expect(close.question).toBe("gate-scope-g1");
    expect(close.id).toBe(`close-${close.question}`);
    expect(close.reason).toMatch(/\w+ \w+/);
    expect(close.replacedBy).toBe("gate-scope-2-g1");
    expect(closing).toMatch(/an amendment, your own finding or a changed plan/);
    expect(closing).toContain("Never use a closed id again");
    expect(closing).toContain("ask every item that still needs an answer, changed or not");
  });

  it("stays as it is once a person has answered it", () => {
    expect(closing).toContain("Never close an answered Question");
    expect(closing).toContain("Act on the answer only where what you asked still holds");
  });

  it("is named by the new one on a Fleet that cannot close it", () => {
    expect(closing).toContain("A Fleet before 3.58.2");
    expect(closing).toContain("name the old one in the new Question");
    expect(closing).toContain("Act on an answer to the old one only where both ask the same");
  });

  it("is looked for when an amendment arrives", () => {
    const amended = skill.split("## 7. After an amendment")[1]?.split("## 8.")[0] ?? "";
    expect(amended.replaceAll("\n", " ")).toContain("close each Question it overtakes (section 3)");
  });
});
