import { resolve } from "node:path";
import { checkPlaybookFile, checkRepository, type Problem } from "./check.ts";

const [first, second] = process.argv.slice(2);
const checkingPlaybook = first === "--playbook" && second !== undefined;
const problems = checkingPlaybook
  ? checkPlaybookFile(resolve(second))
  : checkRepository(resolve(first ?? "."));

report(problems, checkingPlaybook ? "playbook passed" : "static checks passed");

function report(problems: Problem[], passed: string): void {
  if (problems.length === 0) {
    console.log(passed);
    return;
  }
  for (const { file, message } of problems) console.error(`${file}: ${message}`);
  console.error(`${problems.length} problems`);
  process.exitCode = 1;
}
