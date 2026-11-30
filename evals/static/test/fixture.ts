import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export type FileTree = Record<string, string>;

export function writeRepository(files: FileTree): string {
  const root = mkdtempSync(join(tmpdir(), "thurstack-static-"));
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return root;
}

export function skillFile(frontmatter: string, body = "# Skill\n"): string {
  return `---\n${frontmatter}\n---\n\n${body}`;
}
