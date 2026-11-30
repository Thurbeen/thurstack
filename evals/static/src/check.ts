import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { checkSkillFile } from "./frontmatter.ts";
import { checkLinks } from "./links.ts";
import { checkVocabulary, loadVocabulary, type Vocabulary } from "./vocabulary.ts";

export type Problem = { file: string; message: string };

const skippedDirectories = new Set([".git", "node_modules", "dist", ".rumdl_cache"]);

export function checkRepository(root: string): Problem[] {
  const vocabulary = loadVocabulary();
  const files = listFiles(root);
  const problems = files.flatMap((file) => checkFile(root, file, vocabulary));
  return [...problems, ...checkSkillDirectories(root)].sort(byFile);
}

function checkFile(root: string, file: string, vocabulary: Vocabulary): Problem[] {
  const text = readFileSync(join(root, file), "utf8");
  const messages = [
    ...(isSkillFile(file) ? checkSkillFile(file.split("/")[1] ?? "", text) : []),
    ...(file.endsWith(".md") ? checkLinks(root, file, text) : []),
    ...checkVocabulary(file, text, vocabulary),
  ];
  return messages.map((message) => ({ file, message }));
}

function isSkillFile(file: string): boolean {
  return /^skills\/[^/]+\/SKILL\.md$/.test(file);
}

function checkSkillDirectories(root: string): Problem[] {
  const skills = join(root, "skills");
  if (!existsSync(skills)) return [];
  return readdirSync(skills, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !existsSync(join(skills, entry.name, "SKILL.md")))
    .map((entry) => ({
      file: `skills/${entry.name}`,
      message: "skill directory has no SKILL.md",
    }));
}

function listFiles(root: string, directory = root): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return skippedDirectories.has(entry.name) ? [] : listFiles(root, path);
    }
    return statSync(path).isFile() ? [relative(root, path).split(sep).join("/")] : [];
  });
}

function byFile(left: Problem, right: Problem): number {
  return left.file < right.file ? -1 : left.file > right.file ? 1 : 0;
}
