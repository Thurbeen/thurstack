import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { answer } from "../src/plugin.ts";
import { request, source } from "./objects.ts";

const root = resolve(import.meta.dirname, "../..");

describe("the protocol", () => {
  it("answers the manifest with its five kinds", async () => {
    const got = await answer("manifest", { id: "m" });
    expect(got.ok).toBe(true);
    expect(got.manifest.name).toBe("thurstack");
    expect(got.manifest.kinds.map((k: { kind: string }) => k.kind)).toEqual([
      "ReviewSource",
      "Review",
      "WorkSource",
      "WorkItem",
      "MonitorSource",
    ]);
  });

  it("accepts only the forge listings and review engines its adapters serve", async () => {
    const { manifest } = await answer("manifest", { id: "m" });
    const spec = manifest.kinds[0].spec.properties;
    expect(spec.forge.properties.listing.enum).toEqual(["fake", "github", "gitlab"]);
    expect(spec.review.properties.engine.enum).toEqual(["generic", "thurview"]);
  });

  it("routes probes and reconcile by the object's kind", async () => {
    expect((await answer("probes", request(source()))).probes).toHaveLength(2);
    expect((await answer("reconcile", request(source()))).plan.status.phase).toBe("Listing");
  });

  it("performs an effect through its adapter, and fails one it does not know", async () => {
    expect(
      await answer("perform", { id: "e", effect: { key: "k", request: { op: "x" } } }),
    ).toEqual({
      id: "e",
      ok: true,
      outcome: { failed: { why: "unknown effect x" } },
    });
  });

  it("fails a call it does not know", async () => {
    expect(await answer("dance", { id: "d" })).toEqual({
      id: "d",
      ok: false,
      why: "unknown call dance",
    });
  });

  it("runs from the checkout with Node alone", () => {
    const out = execFileSync(
      process.execPath,
      [resolve(root, "plugin/src/plugin.ts"), "manifest"],
      {
        input: '{"protocol":1,"plugin":"thurstack","call":"manifest","id":"m"}\n',
        env: { PATH: process.env.PATH ?? "" },
        encoding: "utf8",
      },
    );
    expect(JSON.parse(out)).toMatchObject({ id: "m", ok: true });
  });
});

describe("fleet-plugin.toml", () => {
  it("lists the kinds the manifest answers", async () => {
    const toml = readFileSync(resolve(root, "fleet-plugin.toml"), "utf8");
    const kinds = JSON.parse(/^kinds = (\[.*\])$/m.exec(toml)?.[1] ?? "[]");
    const { manifest } = await answer("manifest", { id: "m" });
    expect(kinds).toEqual(manifest.kinds.map((k: { kind: string }) => k.kind));
    expect(toml).toMatch(/^name = "thurstack"$/m);
  });
});
