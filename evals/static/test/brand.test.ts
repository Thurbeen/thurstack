import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brandFiles } from "../src/brand.ts";
import { checkRepository } from "../src/check.ts";
import { writeRepository } from "./fixture.ts";

const repositoryRoot = join(import.meta.dirname, "../../..");

const still = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img">',
  '<rect class="blink" x="6" y="7" width="52" height="27" fill="#1a080a"/>',
  "</svg>",
  "",
].join("\n");

const moving = still.replace(
  "<rect",
  [
    "<style>",
    "@media (prefers-reduced-motion:no-preference){",
    ".blink{animation:blink 6s step-end infinite}",
    "}",
    "@keyframes blink{50%{opacity:0}}",
    "</style>",
    "<rect",
  ].join("\n"),
);

const logoLine =
  '<p align="center"><picture>' +
  '<source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="brand/logo-dark.svg">' +
  '<source media="(prefers-reduced-motion: reduce)" srcset="brand/logo-light.svg">' +
  '<source media="(prefers-color-scheme: dark)" srcset="brand/logo-animated-dark.svg">' +
  '<img src="brand/logo-animated-light.svg" alt="thurstack" height="64">' +
  "</picture></p>";

function brand(changed: Record<string, string | undefined> = {}): Record<string, string> {
  const files: Record<string, string | undefined> = {
    "README.md": `${logoLine}\n\n# thurstack\n`,
    ...Object.fromEntries(
      brandFiles.map((name) => [`brand/${name}`, name.includes("-animated-") ? moving : still]),
    ),
    ...changed,
  };
  return Object.fromEntries(
    Object.entries(files).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

function problemsIn(files: Record<string, string>) {
  return checkRepository(writeRepository(files));
}

describe("the brand folder", () => {
  it("accepts the eleven files, each for one ground, under a README that opens with the logo", () => {
    expect(problemsIn(brand())).toEqual([]);
  });

  it("reports a name that is missing", () => {
    expect(
      problemsIn(brand({ "brand/mark-mono.svg": undefined, "brand/icon.png": undefined })),
    ).toEqual([
      { file: "brand", message: "icon.png is missing" },
      { file: "brand", message: "mark-mono.svg is missing" },
    ]);
  });

  it("reports a README that does not open with the logo", () => {
    expect(problemsIn(brand({ "README.md": `# thurstack\n\n${logoLine}\n` }))).toEqual([
      {
        file: "README.md",
        message:
          "does not open with the thurstack logo: one picture with the four brand/logo files, still under reduced motion",
      },
    ]);
  });

  it("reports movement outside the reduced-motion rule, and an animated file that stands still", () => {
    expect(
      problemsIn(
        brand({
          "brand/mark-animated-dark.svg": moving.replace(
            "</style>",
            ".blink{animation:blink 6s infinite}\n</style>",
          ),
          "brand/mark-light.svg": still.replace("<rect", '<rect style="transition:opacity 1s"'),
          "brand/logo-animated-light.svg": still,
        }),
      ),
    ).toEqual([
      {
        file: "brand/logo-animated-light.svg",
        message: "does not move under @media (prefers-reduced-motion:no-preference)",
      },
      {
        file: "brand/mark-animated-dark.svg",
        message: "moves outside @media (prefers-reduced-motion:no-preference)",
      },
      {
        file: "brand/mark-light.svg",
        message: "moves outside @media (prefers-reduced-motion:no-preference)",
      },
    ]);
  });

  it("reports a file that loads something from outside", () => {
    const loading = (part: string) => still.replace("<rect", `${part}<rect`);
    expect(
      problemsIn(
        brand({
          "brand/icon.svg": loading('<a href="https://example.invalid/">x</a>'),
          "brand/logo-dark.svg": loading('<rect fill="url(#paint)"/>'),
          "brand/logo-light.svg": loading("<style>@import 'theme.css';</style>"),
          "brand/mark-dark.svg": loading("<script>1</script>"),
          "brand/mark-mono.svg": loading("<foreignObject></foreignObject>"),
        }),
      ),
    ).toEqual([
      { file: "brand/icon.svg", message: "loads from outside the file: href" },
      { file: "brand/logo-dark.svg", message: "loads from outside the file: url(" },
      { file: "brand/logo-light.svg", message: "loads from outside the file: @import" },
      { file: "brand/mark-dark.svg", message: "loads from outside the file: <script" },
      { file: "brand/mark-mono.svg", message: "loads from outside the file: <foreignObject" },
    ]);
  });

  it("still reports a brand file that does not parse or has no viewBox", () => {
    expect(
      problemsIn(
        brand({
          "brand/mark-dark.svg": still.replace("</svg>", ""),
          "brand/mark-light.svg": still.replace(' viewBox="0 0 64 64"', ""),
        }),
      ),
    ).toEqual([
      { file: "brand/mark-dark.svg", message: expect.stringMatching(/^does not parse as XML: /) },
      { file: "brand/mark-light.svg", message: "the svg element has no viewBox" },
    ]);
  });
});

describe("this repository", () => {
  it("keeps the whole brand folder and opens its README with the logo", () => {
    expect(brandFiles.filter((name) => !existsSync(join(repositoryRoot, "brand", name)))).toEqual(
      [],
    );
    expect(
      checkRepository(repositoryRoot).filter(
        ({ file }) => file === "README.md" || file.startsWith("brand"),
      ),
    ).toEqual([]);
  });
});
