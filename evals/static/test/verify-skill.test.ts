import { describe, expect, it } from "vitest";
import { checkRepository } from "../src/check.ts";
import { checkFeatureFile, checkVerifySkill } from "../src/verify-skill.ts";
import { skillFile, writeRepository } from "./fixture.ts";

const sections = ["Launch", "Doctor", "Drive", "Evidence", "Cleanup", "Helpers"];

function verifySkill(headings: string[]): string {
  return skillFile(
    "name: verify-ledger\ndescription: Drives Ledger.",
    headings.map((heading) => `## ${heading}\n\nText.\n`).join("\n"),
  );
}

const feature = [
  "# Add an expense",
  "",
  "## Sub-features",
  "",
  "## How to get to it (user POV)",
  "",
  "## Driving it with verify-ledger",
  "",
  "## Gotchas",
  "",
].join("\n");

describe("checkVerifySkill", () => {
  it("accepts a verify skill with the six sections and a feature index", () => {
    const root = writeRepository({
      ".agents/skills/verify-ledger/SKILL.md": verifySkill(sections),
      ".agents/skills/verify-ledger/features/README.md": "# Map\n",
    });
    const file = ".agents/skills/verify-ledger/SKILL.md";
    expect(checkVerifySkill(root, file, verifySkill(sections))).toEqual([]);
  });

  it("names each missing section and a missing feature index", () => {
    const root = writeRepository({});
    const text = verifySkill(["Launch", "Drive", "Evidence"]);
    expect(checkVerifySkill(root, "skills/verify-ledger/SKILL.md", text)).toEqual([
      'verify skill has no "## Doctor" section',
      'verify skill has no "## Cleanup" section',
      'verify skill has no "## Helpers" section',
      "verify skill has no features/README.md",
    ]);
  });

  it("ignores headings inside code blocks", () => {
    const root = writeRepository({ "skills/verify-x/features/README.md": "" });
    const text = verifySkill(sections.slice(1)) + "\n```md\n## Launch\n```\n";
    expect(checkVerifySkill(root, "skills/verify-x/SKILL.md", text)).toEqual([
      'verify skill has no "## Launch" section',
    ]);
  });
});

describe("checkFeatureFile", () => {
  it("accepts the four sections in order", () => {
    expect(checkFeatureFile(feature)).toEqual([]);
  });

  it("rejects the harness placeholder left in a heading", () => {
    const text = feature.replace("verify-ledger", "<harness>");
    expect(checkFeatureFile(text)).toHaveLength(1);
  });

  it("reports sections that are missing, extra or out of order", () => {
    const text = feature.replace("## Gotchas", "## Notes").replace("## Sub-features\n", "");
    expect(checkFeatureFile(text)).toEqual([
      "feature file sections must be Sub-features, How to get to it (user POV), " +
        "Driving it with <harness>, Gotchas; found How to get to it (user POV), " +
        "Driving it with verify-ledger, Notes",
    ]);
  });
});

describe("checkRepository on verify skills", () => {
  it("checks verify skills and their feature files wherever a skill folder holds them", () => {
    const root = writeRepository({
      ".agents/skills/verify-ledger/SKILL.md": verifySkill(sections.slice(0, 5)),
      ".agents/skills/verify-ledger/features/README.md": "# Map\n",
      ".agents/skills/verify-ledger/features/add-expense.md": feature,
      ".agents/skills/verify-ledger/features/report.md": "# Report\n\n## Gotchas\n",
    });
    expect(checkRepository(root)).toEqual([
      {
        file: ".agents/skills/verify-ledger/SKILL.md",
        message: 'verify skill has no "## Helpers" section',
      },
      {
        file: ".agents/skills/verify-ledger/features/report.md",
        message:
          "feature file sections must be Sub-features, How to get to it (user POV), " +
          "Driving it with <harness>, Gotchas; found Gotchas",
      },
    ]);
  });

  it("holds the feature-map example to the same contract", () => {
    const root = writeRepository({
      "skills/create-verification-skill/SKILL.md": skillFile(
        "name: create-verification-skill\ndescription: Writes verify skills.",
      ),
      "skills/create-verification-skill/references/feature-map-example/README.md": "# Map\n",
      "skills/create-verification-skill/references/feature-map-example/broken.md": "# Broken\n",
    });
    expect(checkRepository(root)).toContainEqual({
      file: "skills/create-verification-skill/references/feature-map-example/broken.md",
      message:
        "feature file sections must be Sub-features, How to get to it (user POV), " +
        "Driving it with <harness>, Gotchas; found none",
    });
  });
});
