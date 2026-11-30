import { describe, expect, it } from "vitest";
import { checkRepository } from "../src/check.ts";
import { writeRepository } from "./fixture.ts";

const diagram = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40" role="img">',
  "  <style>",
  "    text { fill: #1f2328; }",
  "    @media (prefers-color-scheme: dark) { text { fill: #e6edf3; } }",
  "  </style>",
  '  <text x="10" y="24">worker</text>',
  "</svg>",
  "",
].join("\n");

const architecture = "# Architecture\n\n![The parts](architecture.svg)\n";

function problemsIn(files: Record<string, string>) {
  return checkRepository(writeRepository(files));
}

describe("the docs tree", () => {
  it("accepts plain names, a README index, and a linked diagram that reads in both themes", () => {
    expect(
      problemsIn({
        "docs/architecture.md": architecture,
        "docs/architecture.svg": diagram,
        "docs/plugin/README.md": "# Plugin\n\n[Review](review-source.md)\n",
        "docs/plugin/review-source.md": '# ReviewSource\n\n<img src="../architecture.svg">\n',
      }),
    ).toEqual([]);
  });

  it("reports names that are not lowercase kebab-case or carry a version or a date", () => {
    expect(
      problemsIn({
        "docs/Getting_Started.md": "# Start\n",
        "docs/architecture-v2.md": "# Architecture\n",
        "docs/release-notes-2024-03.md": "# Notes\n",
        "docs/Old Plans/plan.md": "# Plan\n",
      }),
    ).toEqual([
      {
        file: "docs/Getting_Started.md",
        message: 'name "Getting_Started.md" is not lowercase kebab-case',
      },
      {
        file: "docs/Old Plans/plan.md",
        message: 'name "Old Plans" is not lowercase kebab-case',
      },
      {
        file: "docs/architecture-v2.md",
        message:
          'name "architecture-v2.md" carries a version or a date; name the thing, git keeps its history',
      },
      {
        file: "docs/release-notes-2024-03.md",
        message:
          'name "release-notes-2024-03.md" carries a version or a date; name the thing, git keeps its history',
      },
    ]);
  });

  it("reports a diagram that does not parse, has no viewBox or ignores the dark theme", () => {
    expect(
      problemsIn({
        "docs/architecture.md": "![a](a.svg) ![b](b.svg) ![c](c.svg)\n",
        "docs/a.svg": diagram.replace("</svg>", ""),
        "docs/b.svg": diagram.replace(' viewBox="0 0 120 40"', ' width="120"'),
        "docs/c.svg": diagram.replace(/ *@media.*\n/, ""),
      }),
    ).toEqual([
      { file: "docs/a.svg", message: expect.stringMatching(/^does not parse as XML: /) },
      { file: "docs/b.svg", message: "the svg element has no viewBox" },
      {
        file: "docs/c.svg",
        message:
          "has no prefers-color-scheme rule; give it colours for the light and the dark theme",
      },
    ]);
  });

  it("reports a diagram that embeds a raster over the limit, and allows a small one", () => {
    const raster = (size: number) =>
      diagram.replace(
        "</svg>",
        `<image href="data:image/png;base64,${"A".repeat(size)}" width="8" height="8"/>\n</svg>`,
      );
    expect(
      problemsIn({
        "docs/architecture.md": "![icon](icon.svg) ![photo](photo.svg)\n",
        "docs/icon.svg": raster(800),
        "docs/photo.svg": raster(20_000),
      }),
    ).toEqual([
      {
        file: "docs/photo.svg",
        message:
          "embeds 20000 characters of raster data; the limit is 4096: draw it as vector shapes",
      },
    ]);
  });

  it("reports a diagram under docs/ that no doc links to", () => {
    expect(
      problemsIn({
        "docs/architecture.md": "# Architecture\n\n```text\n![The parts](flow.svg)\n```\n",
        "docs/flow.svg": diagram,
      }),
    ).toEqual([
      {
        file: "docs/flow.svg",
        message: "no doc links to this diagram; link it from the doc it belongs to, or delete it",
      },
    ]);
  });

  it("checks the content of a diagram outside docs/ too", () => {
    expect(
      problemsIn({
        "skills/docs/SKILL.md":
          "---\nname: docs\ndescription: Docs.\n---\n\n[Template](references/diagram.svg)\n",
        "skills/docs/references/diagram.svg": diagram.replace(/ *@media.*\n/, ""),
      }),
    ).toEqual([
      {
        file: "skills/docs/references/diagram.svg",
        message:
          "has no prefers-color-scheme rule; give it colours for the light and the dark theme",
      },
    ]);
  });
});
