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
