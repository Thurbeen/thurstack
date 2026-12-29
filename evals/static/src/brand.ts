export const brandFiles = [
  "icon.png",
  "icon.svg",
  "logo-animated-dark.svg",
  "logo-animated-light.svg",
  "logo-dark.svg",
  "logo-light.svg",
  "mark-animated-dark.svg",
  "mark-animated-light.svg",
  "mark-dark.svg",
  "mark-light.svg",
  "mark-mono.svg",
];

const brandFolder = "brand/";
const readme = "README.md";
const motionRule = "@media (prefers-reduced-motion:no-preference)";
const motionBlock =
  /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g;
const movement = /\b(?:animation|transition)(?:-[a-z-]+)?\s*:|<animate|<set\b/;
const outsideLoads = ["href", "url(", "@import", "<script", "<foreignObject"];
const overlay = /class="[^"]*\b(?:lit|turn|pulse)\b[^"]*"/;
const overlaysHidden = ".lit,.turn,.pulse{opacity:0}";
const readmeLogo = new RegExp(
  [
    '^<p align="center">',
    "<picture>",
    '<source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="brand/logo-dark.svg">',
    '<source media="(prefers-reduced-motion: reduce)" srcset="brand/logo-light.svg">',
    '<source media="(prefers-color-scheme: dark)" srcset="brand/logo-animated-dark.svg">',
    '<img src="brand/logo-animated-light.svg" alt="thurstack" height="64">',
    "</picture>",
    "</p>$",
  ]
    .map((part) => part.replace(/[.()]/g, "\\$&"))
    .join("\\s*"),
);

export type BrandProblem = { file: string; message: string };

export function isBrandFile(file: string): boolean {
  return file.startsWith(brandFolder);
}

export function checkBrandSvg(file: string, text: string): string[] {
  const lowerCase = text.toLowerCase();
  const atRest = text.replace(motionBlock, "");
  const animated = file.includes("-animated-");
  const movesInsideRule = (text.match(motionBlock) ?? []).some((block) => movement.test(block));
  return [
    ...outsideLoads
      .filter((load) => lowerCase.includes(load.toLowerCase()))
      .map((load) => `loads from outside the file: ${load}`),
    ...(movement.test(atRest) ? [`moves outside ${motionRule}`] : []),
    ...(animated && !movesInsideRule ? [`does not move under ${motionRule}`] : []),
    ...(animated && overlay.test(text) && !atRest.includes(overlaysHidden)
      ? [`shows an overlay at rest: put ${overlaysHidden} outside ${motionRule}`]
      : []),
  ];
}

export function checkBrandFolder(files: string[], readmeText: string | undefined): BrandProblem[] {
  const held = files.filter(isBrandFile).map((file) => file.slice(brandFolder.length));
  if (held.length === 0) return [];
  const firstLine = readmeText?.split("\n")[0] ?? "";
  return [
    ...brandFiles
      .filter((name) => !held.includes(name))
      .map((name) => ({ file: "brand", message: `${name} is missing` })),
    ...held
      .filter((name) => name !== readme && !brandFiles.includes(name))
      .map((name) => ({
        file: `${brandFolder}${name}`,
        message: "is not one of the logo files; brand/ holds the eleven names and README.md only",
      })),
    ...(readmeLogo.test(firstLine)
      ? []
      : [
          {
            file: readme,
            message:
              "does not open with the thurstack logo: one picture with the four brand/logo files, still under reduced motion",
          },
        ]),
  ];
}
