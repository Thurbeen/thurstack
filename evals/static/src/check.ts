import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { checkSkillFile } from "./frontmatter.ts";
import { checkLinks } from "./links.ts";
import { checkPlaybook, type PlaybookContext } from "./playbook.ts";
import {
  checkFeatureFile,
  checkVerifySkill,
  featureFile,
  verifySkillFile,
} from "./verify-skill.ts";
import { checkVocabulary, loadVocabulary, type Vocabulary } from "./vocabulary.ts";

export type Problem = { file: string; message: string };

const skippedDirectories = new Set([".git", "node_modules", "dist", ".rumdl_cache"]);

const pendingSkillsFile = "evals/static/pending-skills.json";
const playbookFile = /^skills\/thurstack\/playbooks\/([^/]+)\.md$/;

type Context = { vocabulary: Vocabulary; playbook: PlaybookContext };

export function checkRepository(root: string): Problem[] {
  const files = listFiles(root);
  const context: Context = {
    vocabulary: loadVocabulary(),
    playbook: {
      skills: new Set(listSkills(root)),
      pendingSkills: new Set(loadPendingSkills()),
      playbooks: new Set(files.flatMap((file) => playbookFile.exec(file)?.[1] ?? [])),
    },
  };
  const problems = files.flatMap((file) => checkFile(root, file, context));
  return [
    ...problems,
    ...checkSkillDirectories(root),
    ...checkPendingSkills(context.playbook),
  ].sort(byFile);
}

function checkFile(root: string, file: string, context: Context): Problem[] {
  const text = readFileSync(join(root, file), "utf8");
  const messages = [
    ...(isSkillFile(file) ? checkSkillFile(file.split("/")[1] ?? "", text) : []),
    ...(playbookFile.test(file) ? checkPlaybook(file, text, context.playbook) : []),
    ...(verifySkillFile.test(file) ? checkVerifySkill(root, file, text) : []),
    ...(featureFile.test(file) ? checkFeatureFile(text) : []),
    ...(file.endsWith(".md") ? checkLinks(root, file, text) : []),
    ...checkVocabulary(file, text, context.vocabulary),
  ];
  return messages.map((message) => ({ file, message }));
}

function isSkillFile(file: string): boolean {
  return /^skills\/[^/]+\/SKILL\.md$/.test(file);
}

function loadPendingSkills(): string[] {
  return JSON.parse(readFileSync(new URL("../pending-skills.json", import.meta.url), "utf8"));
}

function checkPendingSkills({ skills, pendingSkills }: PlaybookContext): Problem[] {
  return [...pendingSkills]
    .filter((skill) => skills.has(skill))
    .map((skill) => ({
      file: pendingSkillsFile,
      message: `skill "${skill}" exists under skills/; remove it from the pending list`,
    }));
}

function listSkills(root: string): string[] {
  const skills = join(root, "skills");
  if (!existsSync(skills)) return [];
  return readdirSync(skills, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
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
