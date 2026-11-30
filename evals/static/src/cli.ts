import { resolve } from "node:path";
import { checkRepository } from "./check.ts";

const root = resolve(process.argv[2] ?? ".");
const problems = checkRepository(root);

if (problems.length === 0) {
  console.log("static checks passed");
} else {
  for (const { file, message } of problems) console.error(`${file}: ${message}`);
  console.error(`${problems.length} problems`);
  process.exitCode = 1;
}
