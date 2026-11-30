import { describe, expect, it } from "vitest";
import { checkVocabulary, loadVocabulary, type Vocabulary } from "../src/vocabulary.ts";

const vocabulary: Vocabulary = {
  scan: ["skills", "plugin/src"],
  allow: ["skills/*/references/forge/", "plugin/src/adapters/"],
  ports: [
    { port: "forge", anyCase: ["GitHub", "gh"], exactCase: [] },
    { port: "tracker", anyCase: [], exactCase: ["Linear"] },
  ],
};

describe("checkVocabulary", () => {
  it("reports a vendor name in a skill with its port and line", () => {
    expect(
      checkVocabulary("skills/demo/SKILL.md", "intro\nOpen it on github.", vocabulary),
    ).toEqual(['line 2: names the forge vendor "GitHub"; name the port instead']);
  });

  it("matches whole words only", () => {
    expect(checkVocabulary("skills/demo/SKILL.md", "a high ghost", vocabulary)).toEqual([]);
    expect(checkVocabulary("skills/demo/SKILL.md", "run `gh pr view`", vocabulary)).toHaveLength(1);
  });

  it("matches exact-case terms only in their own case", () => {
    expect(checkVocabulary("skills/demo/SKILL.md", "keep a linear history", vocabulary)).toEqual(
      [],
    );
    expect(checkVocabulary("skills/demo/SKILL.md", "file it in Linear", vocabulary)).toHaveLength(
      1,
    );
  });

  it("allows vendor names in allowlisted folders", () => {
    expect(checkVocabulary("skills/demo/references/forge/x.md", "GitHub", vocabulary)).toEqual([]);
    expect(checkVocabulary("plugin/src/adapters/forge/x.ts", "GitHub", vocabulary)).toEqual([]);
  });

  it("ignores files outside the scanned folders", () => {
    expect(checkVocabulary("README.md", "GitHub", vocabulary)).toEqual([]);
    expect(checkVocabulary("plugin/test/x.ts", "GitHub", vocabulary)).toEqual([]);
  });

  it("allows fleet and git", () => {
    expect(checkVocabulary("skills/demo/SKILL.md", "fleet declare; git push", vocabulary)).toEqual(
      [],
    );
  });
});

describe("the shipped vocabulary", () => {
  const shipped = loadVocabulary();

  it.each(["GitHub", "GitLab", "Jira", "Claude", "Codex", "PagerDuty", "Grafana", "Slack"])(
    "flags %s in a skill",
    (term) => {
      expect(checkVocabulary("skills/demo/SKILL.md", term, shipped)).toHaveLength(1);
    },
  );

  it.each([
    "skills/*/references/forge/",
    "skills/*/references/harness/",
    "skills/*/references/engines/",
    "plugin/src/adapters/",
  ])("allowlists %s", (folder) => {
    expect(shipped.allow).toContain(folder);
  });
});
