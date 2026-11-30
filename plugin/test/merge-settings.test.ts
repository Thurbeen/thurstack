import { describe, expect, it } from "vitest";
import { manifest } from "../src/manifest.ts";
import type { J } from "../src/protocol.ts";
import { stageBrief } from "../src/work-brief.ts";
import { schemaErrors } from "./admission.ts";
import { ITEM } from "./work-objects.ts";

const kinds: J[] = manifest().kinds;
const specOf = (kind: string) => kinds.find((k) => k.kind === kind).spec;
const rebaseWithAdminException = {
  method: "rebase",
  admin: {
    allow: true,
    reason: "the CI runners refuse every job until the billing limit is raised",
    until: "the required checks can run",
  },
};

function errorsFor(merge: J, kind = "WorkSource"): string[] {
  return schemaErrors(specOf(kind).properties.settings, { merge });
}

describe("the merge setting", () => {
  it.each([
    ["the shorthand auto", "auto"],
    ["the shorthand ask", "ask"],
    ["a rebase-only repository", { method: "rebase" }],
    ["the forge's auto-merge", { flow: "auto-merge", method: "squash" }],
    ["a merge queue", { flow: "queue" }],
    ["a person merges", { flow: "ask" }],
    ["the change stays a draft", { flow: "draft" }],
    ["direct with a merge commit", { flow: "direct", method: "merge" }],
    ["an admin exception with its reason and expiry", rebaseWithAdminException],
  ])("takes %s", (_name, merge) => {
    expect(errorsFor(merge)).toEqual([]);
    expect(errorsFor(merge, "MonitorSource")).toEqual([]);
  });

  it.each([
    ["a method the forges do not have", { method: "fast-forward" }],
    ["a flow it does not know", { flow: "yolo" }],
    ["an admin exception without a reason", { admin: { allow: true } }],
    ["an admin exception that is not opt-in", { admin: { reason: "billing" } }],
    ["an unknown key", { bypass: true }],
  ])("refuses %s", (_name, merge) => {
    expect(errorsFor(merge)).not.toEqual([]);
  });

  it("reaches the brief as dotted lines a worker reads", () => {
    const brief = stageBrief({
      item: ITEM,
      playbook: "feature",
      step: { stages: [{ id: "build" }] } as never,
      settings: { merge: rebaseWithAdminException },
      input: { title: "Add the map", text: "" },
      earlier: [],
      facts: [],
    });
    expect(brief).toContain(
      [
        "- merge.method: rebase",
        "- merge.admin.allow: true",
        "- merge.admin.reason: the CI runners refuse every job until the billing limit is raised",
        "- merge.admin.until: the required checks can run",
      ].join("\n"),
    );
  });
});
