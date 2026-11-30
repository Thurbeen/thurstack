const fencedBlock = /^(`{3,}|~{3,})[\s\S]*?^\1[^\S\n]*$/gm;
const inlineCode = /`[^`\n]*`/g;

export function withoutCode(text: string): string {
  return text.replace(fencedBlock, blankLines).replace(inlineCode, blankLines);
}

function blankLines(match: string): string {
  return match.replace(/[^\n]/g, " ");
}
