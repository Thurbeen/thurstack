import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { Ajv2020, type ErrorObject } from "ajv/dist/2020.js";
import { parse } from "yaml";

export type PlaybookContext = {
  skills: ReadonlySet<string>;
  pendingSkills: ReadonlySet<string>;
  playbooks: ReadonlySet<string>;
};

type Stage = { id: string; skill?: string; playbook?: string; then?: string };
type Gate = { id: string; after: string; options?: string[]; on_reject?: Record<string, string> };
type Playbook = { name: string; stages: Stage[]; gates?: Gate[] };

const frontmatterBlock = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const endOfPlaybook = "end";

const validate = new Ajv2020({ allErrors: true, verbose: true })
  .addKeyword({ keyword: "message", schemaType: "string" })
  .compile<Playbook>(
    JSON.parse(
      readFileSync(new URL("../../../schemas/playbook.schema.json", import.meta.url), "utf8"),
    ),
  );

export function checkPlaybook(file: string, text: string, context: PlaybookContext): string[] {
  const block = frontmatterBlock.exec(text);
  if (!block) return ["playbook must start with a YAML frontmatter block between --- lines"];
  let fields: unknown;
  try {
    fields = parse(block[1] ?? "");
  } catch (error) {
    return [`frontmatter is not valid YAML: ${(error as Error).message.split("\n")[0]}`];
  }
  if (!validate(fields)) return (validate.errors ?? []).filter(isReportable).map(describeError);
  const body = text.slice(block[0].length);
  return [
    ...checkName(file, fields),
    ...checkStages(fields, context),
    ...checkGates(fields),
    ...checkBodySections(fields, body),
  ];
}

function isReportable(error: ErrorObject): boolean {
  return error.keyword !== "if" && error.keyword !== "allOf";
}

function describeError(error: ErrorObject): string {
  const path = error.instancePath || "/";
  const message = (error.parentSchema as { message?: string } | undefined)?.message;
  if (error.keyword === "not" && message) return `${path} ${message}`;
  if (error.keyword === "enum") {
    const allowed = (error.params as { allowedValues: string[] }).allowedValues.join(", ");
    return `${path} ${error.message}: ${allowed}`;
  }
  if (error.keyword === "additionalProperties") {
    const property = (error.params as { additionalProperty: string }).additionalProperty;
    return `${path} ${error.message}: ${property}`;
  }
  return `${path} ${error.message}`;
}

function checkName(file: string, playbook: Playbook): string[] {
  const fileName = basename(file, ".md");
  return playbook.name === fileName
    ? []
    : [`name "${playbook.name}" must match its file name "${fileName}"`];
}

function checkStages(playbook: Playbook, context: PlaybookContext): string[] {
  const seen = new Set<string>();
  return playbook.stages.flatMap((stage) => {
    const problems: string[] = [];
    if (seen.has(stage.id)) problems.push(`stage id "${stage.id}" is used twice`);
    seen.add(stage.id);
    for (const reference of [stage.skill, stage.then]) {
      const skill = reference?.split("#")[0];
      if (skill && !context.skills.has(skill) && !context.pendingSkills.has(skill)) {
        problems.push(
          `stage "${stage.id}" names skill "${skill}", which is neither under skills/ nor pending`,
        );
      }
    }
    if (stage.playbook && !context.playbooks.has(stage.playbook)) {
      problems.push(
        `stage "${stage.id}" names playbook "${stage.playbook}", which is not in skills/thurstack/playbooks/`,
      );
    }
    return problems;
  });
}

function checkGates(playbook: Playbook): string[] {
  const stageIds = new Set(playbook.stages.map((stage) => stage.id));
  return (playbook.gates ?? []).flatMap((gate) => {
    const problems: string[] = [];
    if (!stageIds.has(gate.after)) {
      problems.push(`gate "${gate.id}" comes after "${gate.after}", which is not a stage`);
    }
    const [continueOption, ...rejectOptions] = gate.options ?? [];
    const onReject = gate.on_reject ?? {};
    for (const [option, target] of Object.entries(onReject)) {
      if (target !== endOfPlaybook && !stageIds.has(target)) {
        problems.push(
          `gate "${gate.id}" sends "${option}" to "${target}", which is neither a stage nor end`,
        );
      }
      if (option === continueOption) {
        problems.push(
          `gate "${gate.id}" maps "${option}" in on_reject, but the first option continues`,
        );
      } else if (!rejectOptions.includes(option)) {
        problems.push(`gate "${gate.id}" maps "${option}" in on_reject, which is not an option`);
      }
    }
    for (const option of rejectOptions.filter((option) => !(option in onReject))) {
      problems.push(`gate "${gate.id}" option "${option}" has no on_reject target`);
    }
    return problems;
  });
}

function checkBodySections(playbook: Playbook, body: string): string[] {
  const headings = new Set(
    body
      .split("\n")
      .filter((line) => line.startsWith("## "))
      .map((line) => line.slice(3).trim()),
  );
  return playbook.stages
    .filter((stage) => !headings.has(stage.id))
    .map((stage) => `stage "${stage.id}" has no "## ${stage.id}" section in the body`);
}
