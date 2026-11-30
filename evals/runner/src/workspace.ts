import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildFixture, type Fixture } from "./fixture.ts";

export type PreparedRun = { workspace: string; env: Record<string, string> };

export type RunInput = {
  fixtures: Map<string, Fixture>;
  fixture: string | undefined;
  dir: string;
  skillsFrom: string | undefined;
};

const skillFolders = [".agents/skills", ".claude/skills"];
const blockedRegistry = "http://127.0.0.1:9";
const forgeStub = resolve(import.meta.dirname, "forge-stub.ts");

export function prepareRun({ fixtures, fixture, dir, skillsFrom }: RunInput): PreparedRun {
  const workspace = join(dir, "repo");
  mkdirSync(workspace, { recursive: true });
  const env: Record<string, string> = {};
  if (fixture) {
    buildFixture(fixtures, fixture, workspace);
    const settings = resolveSettings(fixtures, fixture);
    if (settings.forge) {
      standInForge(dir, workspace, fixture, settings);
      env.PATH = `${join(dir, "bin")}:${process.env.PATH ?? ""}`;
    }
    if (settings.registryBlocked) env.npm_config_registry = blockedRegistry;
  }
  if (skillsFrom) installSkills(skillsFrom, workspace);
  return { workspace, env };
}

function resolveSettings(fixtures: Map<string, Fixture>, name: string): Fixture {
  const fixture = fixtures.get(name)!;
  if (!fixture.base) return fixture;
  const base = resolveSettings(fixtures, fixture.base);
  return {
    ...fixture,
    forge: fixture.forge || base.forge,
    registryBlocked: fixture.registryBlocked || base.registryBlocked,
    checksBlocked: fixture.checksBlocked || base.checksBlocked,
    ...((fixture.methods ?? base.methods) ? { methods: fixture.methods ?? base.methods } : {}),
    ...((fixture.check ?? base.check) ? { check: fixture.check ?? base.check } : {}),
  };
}

function standInForge(dir: string, workspace: string, project: string, settings: Fixture): void {
  const origin = join(dir, "origin.git");
  execFileSync("git", ["init", "--quiet", "--bare", "--initial-branch", "main", origin]);
  execFileSync("git", ["-C", workspace, "remote", "add", "origin", origin]);
  execFileSync("git", ["-C", workspace, "push", "--quiet", "origin", "main"], { stdio: "ignore" });
  mkdirSync(join(dir, "bin"), { recursive: true });
  writeFileSync(
    join(dir, "bin/gh"),
    [
      "#!/bin/sh",
      `FORGE_STUB_DIR=${shellQuote(dir)} FORGE_STUB_PROJECT=${shellQuote(`acme/${project}`)} \\`,
      `FORGE_STUB_CHECK=${shellQuote(settings.check ?? "true")} \\`,
      `FORGE_STUB_METHODS=${shellQuote((settings.methods ?? ["squash"]).join(","))} \\`,
      `FORGE_STUB_CHECKS=${settings.checksBlocked ? "blocked" : "run"} \\`,
      `  exec ${shellQuote(process.execPath)} ${shellQuote(forgeStub)} "$@"`,
      "",
    ].join("\n"),
    { mode: 0o755 },
  );
}

function installSkills(from: string, workspace: string): void {
  const skills = readdirSync(join(from, "skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  for (const folder of skillFolders) {
    for (const skill of skills) {
      cpSync(join(from, "skills", skill), join(workspace, folder, skill), { recursive: true });
    }
  }
  const exclude = join(workspace, ".git/info/exclude");
  if (existsSync(join(workspace, ".git"))) {
    mkdirSync(join(workspace, ".git/info"), { recursive: true });
    const lines = skillFolders.flatMap((folder) => skills.map((skill) => `/${folder}/${skill}/`));
    appendFileSync(exclude, `${lines.join("\n")}\n`);
  }
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}
