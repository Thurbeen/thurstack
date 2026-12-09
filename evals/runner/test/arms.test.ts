import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkoutArm } from "../src/arms.ts";

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "thurstack-arms-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);
  git("init", "--quiet");
  mkdirSync(join(dir, "skills/unslop"), { recursive: true });
  writeFileSync(join(dir, "skills/unslop/SKILL.md"), "one\n");
  git("add", ".");
  git("commit", "--quiet", "-m", "one");
  return dir;
}

describe("checkoutArm", () => {
  it("records HEAD and says when skills/ holds changes HEAD does not", () => {
    const dir = repo();
    expect(checkoutArm(dir).dirty).toBeUndefined();
    writeFileSync(join(dir, "skills/unslop/SKILL.md"), "two\n");
    expect(checkoutArm(dir)).toMatchObject({ id: "checkout", dirty: true });
  });
});
