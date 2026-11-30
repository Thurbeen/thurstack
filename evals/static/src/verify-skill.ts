import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { withoutCode } from "./markdown.ts";

export const verifySkillFile = /(^|\/)skills\/verify-[^/]+\/SKILL\.md$/;
export const featureFile =
  /(^|\/)(skills\/verify-[^/]+\/features|skills\/create-verification-skill\/references\/feature-map-example)\/(?!README\.md$)[^/]+\.md$/;

const verifySections = ["Launch", "Doctor", "Drive", "Evidence", "Cleanup", "Helpers"];
const featureSections = [
  "Sub-features",
  "How to get to it (user POV)",
  "Driving it with <harness>",
  "Gotchas",
];

export function checkVerifySkill(root: string, file: string, text: string): string[] {
  const headings = new Set(secondLevelHeadings(text));
  const missingSections = verifySections
    .filter((section) => !headings.has(section))
    .map((section) => `verify skill has no "## ${section}" section`);
  const hasFeatureIndex = existsSync(join(root, dirname(file), "features", "README.md"));
  return hasFeatureIndex
    ? missingSections
    : [...missingSections, "verify skill has no features/README.md"];
}

export function checkFeatureFile(text: string): string[] {
  const headings = secondLevelHeadings(text);
  const matches =
    headings.length === featureSections.length &&
    headings.every((heading, index) => matchesFeatureSection(heading, featureSections[index]));
  if (matches) return [];
  const found = headings.length === 0 ? "none" : headings.join(", ");
  return [`feature file sections must be ${featureSections.join(", ")}; found ${found}`];
}

function matchesFeatureSection(heading: string, section: string | undefined): boolean {
  return section === "Driving it with <harness>"
    ? /^Driving it with (?!<)\S/.test(heading)
    : heading === section;
}

function secondLevelHeadings(text: string): string[] {
  return [...withoutCode(text).matchAll(/^## (.+?)\s*$/gm)].map((match) => match[1] ?? "");
}
