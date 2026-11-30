import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import type { J } from "../src/protocol.ts";

const dir = resolve(import.meta.dirname, "../../docs/plugin");

export function documentedObjects(kinds: string[]): { file: string; object: J }[] {
  return readdirSync(dir).flatMap((file) =>
    [...readFileSync(join(dir, file), "utf8").matchAll(/```json\n([\s\S]*?)```/g)]
      .map((block) => JSON.parse(block[1]!))
      .filter((object) => kinds.includes(object.kind))
      .map((object) => ({ file, object })),
  );
}
