import { sections, tables } from "./markdown.ts";

export type Pick = { kind: "playbook" | "skill"; name: string; stage?: string };

export type RoutingCase = {
  id: string;
  group: string;
  brief: string;
  target: Pick;
  trigger: boolean;
  instead?: Pick;
};

const columns = ["Id", "Brief", "Target", "Trigger", "Instead"];
const pickPattern = /^`(playbook|skill):([a-z0-9-]+)`(?:\s+stage\s+`([a-z0-9-]+)`)?/;

export function parseRouting(text: string): { cases: RoutingCase[]; problems: string[] } {
  const cases: RoutingCase[] = [];
  const problems: string[] = [];
  for (const group of sections(text, 2)) {
    for (const table of tables(group.body, group.line + 1)) {
      if (columns.some((column, index) => table.columns[index] !== column)) {
        problems.push(
          `line ${table.line}: table needs the columns ${columns.join(", ")}; it has ${table.columns.join(", ")}`,
        );
        continue;
      }
      for (const row of table.rows) {
        const parsed = parseRow(group.heading, row.cells, cases);
        if (typeof parsed === "string") problems.push(`line ${row.line}: ${parsed}`);
        else cases.push(parsed);
      }
    }
  }
  if (cases.length === 0 && problems.length === 0) problems.push("no routing case found");
  return { cases, problems };
}

export function parsePick(text: string): Pick | undefined {
  const match = pickPattern.exec(text.trim());
  if (!match) return undefined;
  const pick: Pick = { kind: match[1] as Pick["kind"], name: match[2]! };
  if (match[3]) pick.stage = match[3];
  return pick;
}

export function expectedPick(routingCase: RoutingCase): Pick {
  return routingCase.trigger ? routingCase.target : routingCase.instead!;
}

export function formatPick(pick: Pick): string {
  return `${pick.kind}:${pick.name}${pick.stage ? ` stage ${pick.stage}` : ""}`;
}

function parseRow(group: string, cells: string[], seen: RoutingCase[]): RoutingCase | string {
  const [id = "", brief = "", targetCell = "", triggerCell = "", insteadCell = ""] = cells;
  const fail = (message: string) => `case "${id}": ${message}`;
  const target = parsePick(targetCell);
  if (!target) return fail(`target "${targetCell}" is not \`playbook:<name>\` or \`skill:<name>\``);
  if (triggerCell !== "yes" && triggerCell !== "no") {
    return fail(`trigger "${triggerCell}" is not yes or no`);
  }
  const trigger = triggerCell === "yes";
  if (trigger && insteadCell) return fail("trigger yes takes no instead");
  const instead = insteadCell ? parsePick(insteadCell) : undefined;
  if (!trigger && !insteadCell) return fail("trigger no needs an instead");
  if (!trigger && !instead) {
    return fail(
      `instead "${insteadCell}" does not open with \`playbook:<name>\` or \`skill:<name>\``,
    );
  }
  if (seen.some((c) => c.id === id)) return fail("id is already used");
  if (!brief) return fail("brief is empty");
  return { id, group, brief, target, trigger, ...(instead ? { instead } : {}) };
}
