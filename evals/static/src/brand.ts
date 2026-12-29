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
const movement = /\banimation(?:-name)?\s*:|\btransition\s*:|<animate|<set\b/;
const outsideLoads = ["href", "url(", "@import", "<script", "<foreignObject"];
const readmeLogoParts = [
  "<picture>",
  '"(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="brand/logo-dark.svg"',
  '"(prefers-reduced-motion: reduce)" srcset="brand/logo-light.svg"',
  '"(prefers-color-scheme: dark)" srcset="brand/logo-animated-dark.svg"',
  'src="brand/logo-animated-light.svg" alt="thurstack"',
];

export type BrandProblem = { file: string; message: string };

export function isBrandFile(file: string): boolean {
  return file.startsWith(brandFolder);
}

export function checkBrandSvg(file: string, text: string): string[] {
  const movesInsideRule = (text.match(motionBlock) ?? []).some((block) => movement.test(block));
  return [
    ...outsideLoads
      .filter((load) => text.includes(load))
      .map((load) => `loads from outside the file: ${load}`),
    ...(movement.test(text.replace(motionBlock, "")) ? [`moves outside ${motionRule}`] : []),
    ...(file.includes("-animated-") && !movesInsideRule
      ? [`does not move under ${motionRule}`]
      : []),
  ];
}

export function checkBrandFolder(files: string[], readmeText: string | undefined): BrandProblem[] {
  if (!files.some(isBrandFile)) return [];
  const firstLine = readmeText?.split("\n")[0] ?? "";
  return [
    ...brandFiles
      .filter((name) => !files.includes(`${brandFolder}${name}`))
      .map((name) => ({ file: "brand", message: `${name} is missing` })),
    ...(readmeLogoParts.every((part) => firstLine.includes(part))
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
