import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export type Arm = {
  id: string;
  ref: string;
  commit?: string;
  skills?: Record<string, string>;
  dirty?: boolean;
};

export const checkout = "checkout";

export function checkoutArm(root: string): Arm {
  const commit = git(root, "rev-parse", "HEAD");
  const dirty = git(root, "status", "--porcelain", "--", "skills") !== "";
  return {
    id: checkout,
    ref: checkout,
    commit,
    skills: skillTrees(root, commit),
    ...(dirty ? { dirty } : {}),
  };
}

export function resolveArms(root: string, refs: string[]): Arm[] {
  return refs.map((ref, index) => {
    const commit = git(root, "rev-parse", "--verify", `${ref}^{commit}`);
    return {
      id: String.fromCharCode("a".charCodeAt(0) + index),
      ref,
      commit,
      skills: skillTrees(root, commit),
    };
  });
}

export function skillsSource(root: string, arm: Arm, store: string): string {
  if (arm.ref === checkout || !arm.commit) return root;
  const dir = join(store, "arms", arm.id);
  mkdirSync(dir, { recursive: true });
  const archive = execFileSync("git", ["-C", root, "archive", arm.commit, "skills"], {
    maxBuffer: 256 * 1024 * 1024,
  });
  execFileSync("tar", ["-x", "-C", dir], { input: archive });
  return dir;
}

function skillTrees(root: string, commit: string): Record<string, string> {
  const listing = git(root, "ls-tree", "-d", `${commit}:skills`);
  return Object.fromEntries(
    listing
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [meta, name] = line.split("\t");
        return [name!, meta!.split(" ")[2]!];
      }),
  );
}

function git(root: string, ...args: string[]): string {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
}
