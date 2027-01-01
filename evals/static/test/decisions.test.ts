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
    expect(reply).toContain("that names the old one");
    expect(reply).toContain("Act on an answer to the old one only where both ask the same");
    expect(reply).toContain("a gate id of its own");
  });

  it("lets a changed Question take its place in the plan", () => {
    expect(skill).toContain("Until the Question is answered or replaced (section 4)");
    expect(skill).toContain("Once it is answered or replaced");
  });
});
