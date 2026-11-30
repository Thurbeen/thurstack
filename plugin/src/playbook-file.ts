import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { frontmatter } from "./frontmatter.ts";
import type { Env } from "./ports/outcome.ts";
import type { J, Observation } from "./protocol.ts";

export const SKILLS_DIR = "THURSTACK_SKILLS_DIR";
const PLAYBOOK_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const checkoutSkills = resolve(import.meta.dirname, "../../skills");

export function readPlaybook(name: string, env: Env): Observation<J> {
  if (!PLAYBOOK_NAME.test(name)) return { unknown: { why: `NoPlaybook: ${name}` } };
  const path = join(env[SKILLS_DIR] ?? checkoutSkills, "thurstack/playbooks", `${name}.md`);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return { unknown: { why: `NoPlaybook: ${name}` } };
  }
  try {
    return { known: frontmatter(text) };
  } catch (e) {
    return { unknown: { why: `Unreadable: ${(e as Error).message}` } };
  }
}
