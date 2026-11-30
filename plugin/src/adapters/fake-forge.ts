import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Env, ForgeListing } from "../ports/forge-listing.ts";
import type { J, Observation } from "../protocol.ts";

export const FAKE_FORGE_DIR = "THURSTACK_FAKE_FORGE_DIR";

function load(env: Env, name: string): Observation<J> {
  const dir = env[FAKE_FORGE_DIR];
  if (!dir) return { unknown: { why: `${FAKE_FORGE_DIR} is not set` } };
  try {
    return { known: JSON.parse(readFileSync(join(dir, name), "utf8")) };
  } catch (e) {
    return { unknown: { why: `Unreadable: ${(e as Error).message}` } };
  }
}

export const fakeForge: ForgeListing = {
  async listOpenChanges(_forge, project, env) {
    const byProject = load(env, "changes.json");
    if ("unknown" in byProject) return byProject;
    return { known: { changes: byProject.known[project] ?? [] } };
  },

  async whoami(_forge, env) {
    const account = load(env, "account.json");
    if ("unknown" in account) return account;
    const login = account.known.login;
    return login ? { known: { login: String(login) } } : { unknown: { why: "Refused" } };
  },

  async readHeadDate(_forge, _project, head, env) {
    const dates = load(env, "commits.json");
    if ("unknown" in dates) return dates;
    const headAt = Number(dates.known[head]);
    return headAt ? { known: { headAt } } : { unknown: { why: `NotFound: ${head}` } };
  },
};
