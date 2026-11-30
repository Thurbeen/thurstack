import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { readPlaybook } from "../src/playbook-file.ts";

const FLEET = process.env.FLEET_BIN;
const templates = resolve(import.meta.dirname, "../../templates");
const cronTask = JSON.parse(readFileSync(join(templates, "crontask-health-sweep.json"), "utf8"));
const route = readFileSync(join(templates, "gateway-alerts-route.toml"), "utf8");
const alertBrief = readFileSync(join(templates, "alert-brief.txt"), "utf8");

function stagePreamble(brief: string): { playbook: string; stage: string } {
  const match = /^Use the thurstack skill\. Playbook: ([a-z-]+)\. Stage: ([a-z-]+)\.$/.exec(
    brief.split("\n")[0]!,
  );
  if (!match) throw new Error(`no stage preamble: ${brief.split("\n")[0]}`);
  return { playbook: match[1]!, stage: match[2]! };
}

function firstStage(playbook: string): string {
  const read = readPlaybook(playbook, {});
  if (!("known" in read)) throw new Error(read.unknown.why);
  return read.known.stages[0].id;
}

describe("the templates for teams without the plugin", () => {
  it("start the first stage of the health-sweep and alert playbooks", () => {
    const sweep = stagePreamble(cronTask.spec.template.spec.brief);
    expect(sweep).toEqual({ playbook: "health-sweep", stage: firstStage("health-sweep") });
    expect(stagePreamble(alertBrief)).toEqual({ playbook: "alert", stage: firstStage("alert") });
    expect(cronTask.spec).toMatchObject({
      concurrencyPolicy: "Forbid",
      startingDeadlineSeconds: 600,
    });
    expect(route).toMatch(/^mention = "top-level"$/m);
    expect(route).toMatch(/^brief = ".*\/thurstack-alert\.txt"$/m);
  });

  it.skipIf(!FLEET)("are accepted by fleet: the CronTask applies, the route loads", () => {
    const root = mkdtempSync(join(tmpdir(), "thurstack-templates-"));
    mkdirSync(join(root, "chat"));
    const localRoute = route
      .replace(/^brief = .*$/m, `brief = ${JSON.stringify(join(templates, "alert-brief.txt"))}`)
      .replace(
        /^workspace = .*$/m,
        `workspace = { base = ${JSON.stringify(join(root, "alerts"))} }`,
      );
    writeFileSync(
      join(root, "fleet.toml"),
      [
        "version = 1",
        "[data]",
        'dir = "data"',
        "[runtime]",
        'kind = "fake"',
        'dir = "fake"',
        "[gateway.accounts.ops]",
        'platform = "fake"',
        `dir = ${JSON.stringify(join(root, "chat"))}`,
        'bot = "U0FLEET"',
        'inbound = "connection"',
        localRoute,
      ].join("\n"),
    );
    writeFileSync(
      join(root, "operate.json"),
      JSON.stringify({
        apiVersion: "fleet/v1alpha1",
        kind: "TaskConfig",
        metadata: { name: "operate" },
        spec: { harness: "claude-code" },
      }),
    );
    const fleet = (...args: string[]) => {
      const r = spawnSync(FLEET!, ["--config", join(root, "fleet.toml"), ...args], {
        cwd: root,
        env: { PATH: process.env.PATH ?? "", HOME: root },
        encoding: "utf8",
      });
      if (r.status !== 0) throw new Error(`fleet ${args.join(" ")}: ${r.stdout}\n${r.stderr}`);
      return r.stdout;
    };
    fleet("apply", "-f", join(root, "operate.json"));
    fleet("apply", "-f", join(templates, "crontask-health-sweep.json"));
    expect(JSON.parse(fleet("reconcile", "--json")).errors).toEqual([]);
    expect(JSON.parse(fleet("get", "crontask", "health-sweep")).status.phase).toBe("Scheduled");
    expect(JSON.parse(fleet("gateway", "account", "ops", "--json")).name).toBe("ops");
  });
});
