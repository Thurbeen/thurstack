import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ListOpenChanges } from "../ports/forge-listing.ts";

export const FAKE_FORGE_DIR = "THURSTACK_FAKE_FORGE_DIR";

export const fakeForge: ListOpenChanges = async (_forge, project, env) => {
  const dir = env[FAKE_FORGE_DIR];
  if (!dir) return { unknown: { why: `${FAKE_FORGE_DIR} is not set` } };
  try {
    const byProject = JSON.parse(readFileSync(join(dir, "changes.json"), "utf8"));
    return { known: { changes: byProject[project] ?? [] } };
  } catch (e) {
    return { unknown: { why: `Unreadable: ${(e as Error).message}` } };
  }
};
