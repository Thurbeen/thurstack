import { parse } from "yaml";

const specFields = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
]);
const nameFormat = /^(?=.{1,64}$)[a-z0-9]+(-[a-z0-9]+)*$/;
const frontmatterBlock = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const descriptionMaxLength = 1024;
const compatibilityMaxLength = 500;

type Fields = Record<string, unknown>;

export function checkSkillFile(directoryName: string, text: string): string[] {
  const block = frontmatterBlock.exec(text);
  if (!block) return ["SKILL.md must start with a YAML frontmatter block between --- lines"];
  let fields: unknown;
  try {
    fields = parse(block[1] ?? "");
  } catch (error) {
    return [`frontmatter is not valid YAML: ${(error as Error).message.split("\n")[0]}`];
  }
  if (!isMapping(fields)) return ["frontmatter must be a YAML mapping"];
  return [
    ...checkName(directoryName, fields),
    ...checkDescription(fields),
    ...checkUnknownFields(fields),
    ...checkOptionalFields(fields),
  ];
}

function checkName(directoryName: string, fields: Fields): string[] {
  const { name } = fields;
  if (typeof name !== "string") return ["name is required and must be a string"];
  if (!nameFormat.test(name)) {
    return [
      `name "${name}" must be 1-64 lowercase letters, digits and single hyphens, not at either end`,
    ];
  }
  if (name !== directoryName) return [`name "${name}" must match its directory "${directoryName}"`];
  return [];
}

function checkDescription(fields: Fields): string[] {
  const { description } = fields;
  if (typeof description !== "string") return ["description is required and must be a string"];
  if (!withinLength(description, descriptionMaxLength)) {
    return [`description must be 1-${descriptionMaxLength} characters`];
  }
  return [];
}

function checkUnknownFields(fields: Fields): string[] {
  return Object.keys(fields)
    .filter((field) => !specFields.has(field))
    .map((field) => `field "${field}" is not in the Agent Skills spec`);
}

function checkOptionalFields(fields: Fields): string[] {
  const problems: string[] = [];
  const { license, compatibility, metadata } = fields;
  const allowedTools = fields["allowed-tools"];
  if (license !== undefined && typeof license !== "string") {
    problems.push("license must be a string");
  }
  if (
    compatibility !== undefined &&
    !(typeof compatibility === "string" && withinLength(compatibility, compatibilityMaxLength))
  ) {
    problems.push(`compatibility must be 1-${compatibilityMaxLength} characters`);
  }
  if (metadata !== undefined && !isStringMap(metadata)) {
    problems.push("metadata must map string keys to string values");
  }
  if (allowedTools !== undefined && typeof allowedTools !== "string") {
    problems.push("allowed-tools must be a space-separated string");
  }
  return problems;
}

function withinLength(value: string, max: number): boolean {
  return value.trim().length > 0 && value.length <= max;
}

function isMapping(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringMap(value: unknown): boolean {
  return isMapping(value) && Object.values(value).every((entry) => typeof entry === "string");
}
