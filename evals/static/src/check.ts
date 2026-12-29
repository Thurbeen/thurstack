import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEvals } from "../../runner/src/evals.ts";
import { checkBrandFolder, checkBrandSvg, isBrandFile } from "./brand.ts";
import { checkDocName, checkSvg, unlinkedDiagrams } from "./docs.ts";
import { checkFleetCommands } from "./fleet-commands.ts";
import { checkSkillFile } from "./frontmatter.ts";
import { checkLinks } from "./links.ts";
import { checkPlainWords, loadPlainWords, type PlainWord } from "./plain-words.ts";
import { checkPlaybook, type PlaybookContext } from "./playbook.ts";
import {
  checkCitations,
  checkPrinciplesTable,
  loadPrinciples,
  principlesSkill,
} from "./principles.ts";
import { checkVocabulary, loadVocabulary, type Vocabulary } from "./vocabulary.ts";

export type Problem = { file: string; message: string };

const skippedDirectories = new Set([".git", "node_modules", "dist", ".rumdl_cache"]);

const pendingSkillsFile = "evals/static/pending-skills.json";
const playbookFile = /^skills\/thurstack\/playbooks\/([^/]+)\.md$/;
const adHocPlaybookExample = /^skills\/thurstack\/references\/ad-hoc\/[^/]+\.md$/;
const thurstackRoot = fileURLToPath(new URL("../../..", import.meta.url));

type Context = {
  vocabulary: Vocabulary;
  plainWords: PlainWord[];
  playbook: PlaybookContext;
  principles: Set<string> | undefined;
};

export function checkRepository(root: string): Problem[] {
  const files = listFiles(root);
  const context: Context = {
    vocabulary: loadVocabulary(),
    plainWords: loadPlainWords(),
    playbook: playbookContext(root, files),
    principles: loadPrinciples(root),
  };
  const problems = files.flatMap((file) => checkFile(root, file, context));
  return [
    ...problems,
    ...checkSkillDirectories(root),
    ...checkDiagramLinks(root, files),
    ...checkBrandFolder(files, readText(root, "README.md")),
    ...checkPendingSkills(context.playbook),
    ...checkPrinciplesSkill(root, context.principles),
    ...loadEvals(root).problems,
  ].sort(byFile);
}

export function checkPlaybookFile(path: string): Problem[] {
  const context = playbookContext(thurstackRoot, listFiles(thurstackRoot));
  const file = basename(path);
  return checkPlaybook(file, readFileSync(path, "utf8"), context).map((message) => ({
    file: path,
    message,
  }));
}

function playbookContext(root: string, files: string[]): PlaybookContext {
  return {
    skills: new Set(listSkills(root)),
    pendingSkills: new Set(loadPendingSkills(root)),
    playbooks: new Set(files.flatMap((file) => playbookFile.exec(file)?.[1] ?? [])),
  };
}

function checkFile(root: string, file: string, context: Context): Problem[] {
  const text = readFileSync(join(root, file), "utf8");
  const messages = [
    ...(isSkillFile(file) ? checkSkillFile(file.split("/")[1] ?? "", text) : []),
    ...(isPlaybook(file) ? checkPlaybook(file, text, context.playbook) : []),
    ...(file.endsWith(".md") ? checkLinks(root, file, text) : []),
    ...(file.endsWith(".svg") ? checkSvgFile(file, text) : []),
    ...checkDocName(file),
    ...checkVocabulary(file, text, context.vocabulary),
    ...checkPlainWords(file, text, context.plainWords),
    ...checkFleetCommands(file, text),
    ...(context.principles && file.startsWith("skills/") && file.endsWith(".md")
      ? checkCitations(text, context.principles)
      : []),
  ];
  return messages.map((message) => ({ file, message }));
}

function checkSvgFile(file: string, text: string): string[] {
  if (!isBrandFile(file)) return checkSvg(text);
  return [...checkSvg(text, "its own"), ...checkBrandSvg(file, text)];
}

function readText(root: string, file: string): string | undefined {
  const path = join(root, file);
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

function checkDiagramLinks(root: string, files: string[]): Problem[] {
  const texts = files
    .filter((file) => file.endsWith(".md"))
    .map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));
  return unlinkedDiagrams(texts, files).map((file) => ({
    file,
    message: "no doc links to this diagram; link it from the doc it belongs to, or delete it",
  }));
}

function checkPrinciplesSkill(root: string, principles: Set<string> | undefined): Problem[] {
  if (!principles || !existsSync(join(root, principlesSkill))) return [];
  return checkPrinciplesTable(root, principles).map((message) => ({
    file: principlesSkill,
    message,
  }));
}

function isPlaybook(file: string): boolean {
  return playbookFile.test(file) || adHocPlaybookExample.test(file);
}

function isSkillFile(file: string): boolean {
  return /^skills\/[^/]+\/SKILL\.md$/.test(file);
}

function loadPendingSkills(root: string): string[] {
  const file = join(root, pendingSkillsFile);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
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
