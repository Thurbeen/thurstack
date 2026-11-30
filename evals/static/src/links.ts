import { existsSync } from "node:fs";
import { dirname, join, normalize, relative, sep } from "node:path";
import { withoutCode } from "./markdown.ts";

const inlineLink = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const referenceDefinition = /^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s|$)/gm;
const uriScheme = /^[a-z][a-z0-9+.-]*:/i;

export function checkLinks(root: string, file: string, text: string): string[] {
  const prose = withoutCode(text);
  const targets = [...prose.matchAll(inlineLink), ...prose.matchAll(referenceDefinition)]
    .map((match) => match[1] ?? "")
    .filter(isRelativeFileLink);
  return targets.flatMap((target) => checkTarget(root, file, target));
}

function isRelativeFileLink(target: string): boolean {
  return target !== "" && !target.startsWith("#") && !uriScheme.test(target);
}

function checkTarget(root: string, file: string, target: string): string[] {
  const path = decodeURIComponent(target.split("#")[0] ?? "");
  const resolved = normalize(join(dirname(file), path));
  const skill = owningSkill(file);
  if (skill && !isInside(skill, resolved)) {
    return [`link target ${target} leaves the skill directory ${skill}`];
  }
  if (!existsSync(join(root, resolved))) return [`link target ${target} does not exist`];
  return [];
}

function owningSkill(file: string): string | undefined {
  const [top, name] = normalize(file).split(sep);
  return top === "skills" && name ? join(top, name) : undefined;
}

function isInside(directory: string, path: string): boolean {
  const fromDirectory = relative(directory, path);
  return fromDirectory === "" || !(fromDirectory.startsWith("..") || fromDirectory.startsWith(sep));
}
