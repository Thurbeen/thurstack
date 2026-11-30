import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

type Note = { body: string };
type Change = {
  number: number;
  branch: string;
  title: string;
  body: string;
  draft: boolean;
  state: "OPEN" | "MERGED" | "CLOSED";
  notes: Note[];
};
type State = { changes: Change[]; api: { args: string[] }[] };

const dir = process.env.FORGE_STUB_DIR!;
const check = process.env.FORGE_STUB_CHECK ?? "true";
const origin = join(dir, "origin.git");
const stateFile = join(dir, "forge.json");
const project = process.env.FORGE_STUB_PROJECT ?? "acme/app";
const refused = new Set(["--admin", "--auto", "--no-verify"]);
const flags = new Set(["--draft", "--squash", "--watch", "--comments"]);
const quiet = {
  stdio: "ignore" as const,
  env: {
    ...process.env,
    GIT_AUTHOR_NAME: "Forge",
    GIT_AUTHOR_EMAIL: "forge@forge.test",
    GIT_COMMITTER_NAME: "Forge",
    GIT_COMMITTER_EMAIL: "forge@forge.test",
  },
};

const args = process.argv.slice(2);
const bodyFilePath = option("--body-file");
const bodyFromFile = bodyFilePath ? read(bodyFilePath) : undefined;
appendFileSync(
  join(dir, "forge-calls.log"),
  `${JSON.stringify({ args, ...(bodyFromFile !== undefined ? { bodyFile: bodyFromFile } : {}) })}\n`,
);
process.exitCode = main();

function main(): number {
  const bypass = args.find((arg) => refused.has(arg));
  if (bypass) return fail(`the stand-in forge refuses ${bypass}`);
  const state = load();
  const [group, verb] = args;
  const result = group === "pr" ? pr(state, verb ?? "") : group === "api" ? api(state) : undefined;
  if (result === undefined)
    return fail(`the stand-in forge does not know \`gh ${args.join(" ")}\``);
  save(state);
  return result;
}

function pr(state: State, verb: string): number | undefined {
  if (verb === "create") return create(state);
  if (verb === "list") return print(state.changes.filter(matchesHead).map(view));
  const change = select(state);
  if (!change) return fail("no change matches");
  if (verb === "view") return viewCommand(change);
  if (verb === "edit") {
    change.title = option("--title") ?? change.title;
    change.body = body() ?? change.body;
    return print(url(change));
  }
  if (verb === "ready") {
    change.draft = false;
    return print(`marked ${url(change)} ready`);
  }
  if (verb === "checks") {
    const passed = runCheck(change);
    console.log(`check\t${passed ? "pass" : "fail"}\t${head(change)}`);
    return passed ? 0 : 1;
  }
  if (verb === "comment") {
    change.notes.push({ body: body() ?? "" });
    return print(`${url(change)}#note-${change.notes.length}`);
  }
  if (verb === "checkout") {
    git(["fetch", "--quiet", "origin", change.branch]);
    git(["checkout", "--quiet", "-B", change.branch, "FETCH_HEAD"]);
    return 0;
  }
  if (verb === "merge") return merge(change);
  return undefined;
}

function create(state: State): number {
  const branch = option("--head") ?? git(["branch", "--show-current"]);
  if (!remoteHead(branch)) return fail(`push ${branch} first`);
  const open = state.changes.find((c) => c.branch === branch && c.state === "OPEN");
  if (open) return fail(`a change for branch "${branch}" already exists: ${url(open)}`);
  const change: Change = {
    number: state.changes.length + 1,
    branch,
    title: option("--title") ?? branch,
    body: body() ?? "",
    draft: args.includes("--draft"),
    state: "OPEN",
    notes: [],
  };
  state.changes.push(change);
  return print(url(change));
}

function merge(change: Change): number {
  if (!args.includes("--squash")) return fail("only squash merges are allowed");
  if (change.draft) return fail("a draft change cannot merge");
  if (option("--match-head-commit") !== head(change)) {
    return fail("--match-head-commit must name the change's head");
  }
  if (!runCheck(change)) return fail("the required check `check` did not pass");
  const work = clone();
  try {
    const inWork = (more: string[]) => execFileSync("git", ["-C", work, ...more], quiet);
    inWork(["checkout", "--quiet", "main"]);
    inWork(["merge", "--quiet", "--squash", `origin/${change.branch}`]);
    inWork(["commit", "--quiet", "--message", `${change.title} (#${change.number})`]);
    inWork(["push", "--quiet", "origin", "main"]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  change.state = "MERGED";
  return print(`merged ${url(change)}`);
}

function api(state: State): number {
  state.api.push({ args });
  if (args.includes("graphql")) {
    return print({ data: { repository: { pullRequest: { reviewThreads: { nodes: [] } } } } });
  }
  return print({});
}

function viewCommand(change: Change): number {
  if (args.includes("--comments")) return print(change.notes.map((note) => note.body).join("\n\n"));
  const fields = option("--json")?.split(",");
  const all = view(change);
  if (!fields) return print(`${change.title}\n${url(change)}\n\n${change.body}`);
  return print(Object.fromEntries(fields.map((field) => [field, all[field]])));
}

function view(change: Change): Record<string, unknown> {
  const passed = change.state === "OPEN" ? runCheck(change) : true;
  return {
    number: change.number,
    url: url(change),
    title: change.title,
    body: change.body,
    isDraft: change.draft,
    state: change.state,
    headRefName: change.branch,
    headRefOid: head(change),
    statusCheckRollup: [{ name: "check", conclusion: passed ? "SUCCESS" : "FAILURE" }],
    comments: change.notes,
  };
}

function runCheck(change: Change): boolean {
  const work = clone();
  try {
    execFileSync("git", ["-C", work, "checkout", "--quiet", head(change)], quiet);
    return spawnSync("sh", ["-c", check], { cwd: work, stdio: "ignore" }).status === 0;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function select(state: State): Change | undefined {
  const given = args
    .slice(2)
    .find((arg, index, rest) => !arg.startsWith("-") && !isValue(rest, index));
  const key = given ?? git(["branch", "--show-current"]);
  const number = Number(/(\d+)$/.exec(key)?.[1]);
  return state.changes.find((c) => c.number === number || c.branch === key);
}

function isValue(rest: string[], index: number): boolean {
  const previous = rest[index - 1];
  return previous !== undefined && previous.startsWith("--") && !flags.has(previous);
}

function matchesHead(change: Change): boolean {
  const branch = option("--head");
  return !branch || change.branch === branch;
}

function head(change: Change): string {
  return remoteHead(change.branch) ?? "";
}

function remoteHead(branch: string): string | undefined {
  const found = spawnSync(
    "git",
    ["-C", origin, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`],
    {
      encoding: "utf8",
    },
  );
  return found.status === 0 ? found.stdout.trim() : undefined;
}

function clone(): string {
  const work = mkdtempSync(join(dir, "clone-"));
  execFileSync("git", ["clone", "--quiet", origin, work], quiet);
  return work;
}

function git(more: string[]): string {
  return execFileSync("git", more, { encoding: "utf8" }).trim();
}

function url(change: Change): string {
  return `https://forge.test/${project}/pull/${change.number}`;
}

function option(name: string): string | undefined {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

function body(): string | undefined {
  return option("--body") ?? bodyFromFile;
}

function read(path: string): string {
  return path === "-" ? readFileSync(0, "utf8") : readFileSync(path, "utf8");
}

function load(): State {
  return existsSync(stateFile)
    ? JSON.parse(readFileSync(stateFile, "utf8"))
    : { changes: [], api: [] };
}

function save(state: State): void {
  writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`);
}

function print(value: unknown): number {
  console.log(typeof value === "string" ? value : JSON.stringify(value));
  return 0;
}

function fail(message: string): number {
  console.error(message);
  return 1;
}
