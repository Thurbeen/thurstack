import { XMLValidator } from "fast-xml-parser";
import { linkedPaths } from "./links.ts";

export const embeddedRasterLimit = 4096;

const docsFile = /^docs\//;
const folderIndex = "README.md";
const kebabCase = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const versionOrDate = /^(?:v\d+|(?:19|20)\d{2}(?:\d{4})?)$/;
const svgWithViewBox = /<svg\b[^>]*\sviewBox\s*=/;
const colourSchemeRule = /@media[^{]*prefers-color-scheme/;
const embeddedRaster = /data:image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,([A-Za-z0-9+/=\s]*)/g;

export type FileText = { file: string; text: string };

export function checkDocName(file: string): string[] {
  if (!docsFile.test(file)) return [];
  return file
    .split("/")
    .slice(1)
    .filter((name) => !name.startsWith(".") && name !== folderIndex)
    .flatMap(checkName);
}

function checkName(name: string): string[] {
  const stem = name.replace(/\.[^.]+$/, "");
  if (!kebabCase.test(stem)) return [`name "${name}" is not lowercase kebab-case`];
  if (stem.split("-").some((part) => versionOrDate.test(part))) {
    return [`name "${name}" carries a version or a date; name the thing, git keeps its history`];
  }
  return [];
}

export function checkSvg(text: string, ground: "both" | "its own" = "both"): string[] {
  const parsed = XMLValidator.validate(text);
  if (parsed !== true) return [`does not parse as XML: ${parsed.err.msg}`];
  return [
    ...(svgWithViewBox.test(text) ? [] : ["the svg element has no viewBox"]),
    ...(ground === "its own" || colourSchemeRule.test(text)
      ? []
      : ["has no prefers-color-scheme rule; give it colours for the light and the dark theme"]),
    ...checkEmbeddedRasters(text),
  ];
}

function checkEmbeddedRasters(text: string): string[] {
  return [...text.matchAll(embeddedRaster)]
    .map((match) => (match[1] ?? "").replace(/\s/g, "").length)
    .filter((size) => size > embeddedRasterLimit)
    .map(
      (size) =>
        `embeds ${size} characters of raster data; the limit is ${embeddedRasterLimit}: draw it as vector shapes`,
    );
}

export function unlinkedDiagrams(docs: FileText[], files: string[]): string[] {
  const linked = new Set(docs.flatMap(({ file, text }) => linkedPaths(file, text)));
  return files.filter((file) => docsFile.test(file) && file.endsWith(".svg") && !linked.has(file));
}
