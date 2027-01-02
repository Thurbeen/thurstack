import { createHash } from "node:crypto";
import { MAX_ATTEMPTS, attemptKey, deliveredAt, nextAttempt } from "./attempts.ts";
import type { ItemSource } from "./item-source.ts";
import { mark, type TicketComment } from "./ports/tracker.ts";
import { isDeleting, read, type J } from "./protocol.ts";
import { quote } from "./work-brief.ts";

export type Effect = { key: string; request: J };
export type Note = { key: string; kind: string; text: string; reason?: string };

const MAX_NOTES = 50;
const NOTED_KINDS = ["Decision", "Ruling"];

type Declared = { task: J; fact: J; key: (kind: string) => string };

function declarations(tasks: J[]): Declared[] {
  return tasks
    .filter((task) => !isDeleting(task))
    .flatMap((task) =>
      (task.status?.declared ?? [])
        .filter((fact: J) => fact?.id != null)
        .map((fact: J) => ({
          task,
          fact,
          key: (kind: string) => `${kind}/${task.metadata.name}/${fact.id}`,
        })),
    );
}

function answered(task: J, id: string): boolean {
  return task.status?.answered?.[id] != null;
}

function closings(task: J): J[] {
  return (task.status?.declared ?? []).filter((fact: J) => fact?.kind === "QuestionClosed");
}

function closed(task: J, id: string): boolean {
  return closings(task).some((closing) => closing.question === id);
}

function latestReplacement(task: J, id: string): string | null {
  return closings(task).reduce(
    (latest, closing) => (closing.question === latest ? (closing.replacedBy ?? null) : latest),
    id as string | null,
  );
}

function isOpenQuestion({ task, fact }: Declared): boolean {
  const id = String(fact.id);
  return fact.kind === "Question" && !answered(task, id) && !closed(task, id);
}

export function openQuestions(tasks: J[]): Declared[] {
  return declarations(tasks).filter(isOpenQuestion);
}

type Posted = Declared & { postedAt: number };

function posted(questions: Declared[], effects: J): Posted[] {
  return questions.flatMap((d) => {
    const postedAt = deliveredAt(effects, d.key("question"));
    return postedAt === null ? [] : [{ ...d, postedAt }];
  });
}

export function postedQuestions(tasks: J[], effects: J): Posted[] {
  return posted(openQuestions(tasks), effects);
}

type Turn = { task: J; id: string; closedPosts: number[]; postedAt: number };

function turns(tasks: J[], effects: J): Turn[] {
  const byQuestion = new Map<string, Turn>();
  const questions = declarations(tasks).filter(({ fact }) => fact.kind === "Question");
  for (const { task, fact, postedAt } of posted(questions, effects)) {
    const id = latestReplacement(task, String(fact.id));
    if (id === null || answered(task, id) || closed(task, id)) continue;
    const key = `${task.metadata.name}/${id}`;
    const turn = byQuestion.get(key) ?? { task, id, closedPosts: [], postedAt: Infinity };
    if (String(fact.id) === id) turn.postedAt = postedAt;
    else turn.closedPosts.push(postedAt);
    byQuestion.set(key, turn);
  }
  const firstPostedAt = (turn: Turn) => Math.min(...turn.closedPosts, turn.postedAt);
  return [...byQuestion.values()].sort((a, b) => firstPostedAt(a) - firstPostedAt(b));
}

export type WriteBackInput = {
  item: string;
  ticket?: { key: string; url: string };
  source: ItemSource;
  tasks: J[];
  comments: J;
  effects: J;
  sent: string[];
  notes: Note[];
};

export function writeBack(input: WriteBackInput) {
  const { source, ticket } = input;
  const effects: Effect[] = [];
  const notes = [...input.notes];
  const plan = (key: string, request: J) => {
    const attempt = nextAttempt(key, input.effects, input.sent);
    if (attempt && !effects.some((effect) => effect.key === attempt)) {
      effects.push({ key: attempt, request });
    }
  };
  const tracker = ticket && source.tracker ? source.tracker : undefined;

  for (const declaration of declarations(input.tasks)) {
    const { task, fact, key } = declaration;
    if (tracker && isOpenQuestion(declaration)) {
      plan(key("question"), {
        op: "comment",
        tracker,
        ticket: ticket!.key,
        body: questionBody(task.metadata.name, String(fact.id), String(fact.text ?? "")),
        marker: null,
      });
    }
    if (fact.kind === "Finding" && source.tracker) {
      plan(key("finding"), {
        op: "file",
        tracker: source.tracker,
        ticket: findingTicket(input.item, fact, ticket?.url),
      });
    }
    if (fact.kind === "Page" && source.paging?.severities.includes(String(fact.severity))) {
      plan(key("page"), {
        op: "page",
        paging: source.paging,
        page: {
          key: key("page"),
          severity: String(fact.severity),
          title: `${input.item}: ${fact.severity}`,
          text: String(fact.text ?? ""),
        },
      });
    }
    if (NOTED_KINDS.includes(fact.kind) && !notes.some((n) => n.key === key("note"))) {
      notes.push({
        key: key("note"),
        kind: fact.kind,
        text: String(fact.text ?? ""),
        ...(fact.reason ? { reason: String(fact.reason) } : {}),
      });
    }
  }

  const appends = answers(input);
  return { effects, appends, notes: notes.slice(-MAX_NOTES) };
}

function answers(input: WriteBackInput): J[] {
  const comments = read<{ comments: TicketComment[] }>(input.comments);
  if (!comments.ok) return [];
  const replies = comments.value.comments
    .filter((comment) => !comment.mine)
    .sort((a, b) => a.at - b.at);
  const used = new Set<string>();
  const takeReply = (after: number, until: number) => {
    const reply = replies.find(({ id, at }) => at > after && at <= until && !used.has(id));
    if (reply) used.add(reply.id);
    return reply;
  };
  return turns(input.tasks, input.effects).flatMap(({ task, id, closedPosts, postedAt }) => {
    for (const closedPost of closedPosts) takeReply(closedPost, postedAt);
    const reply = takeReply(postedAt, Infinity);
    if (!reply) return [];
    return [
      {
        task: task.metadata.name,
        uid: task.metadata.uid,
        key: `answer-${id}`,
        text: `An answer from the ticket ${input.ticket!.url}, quoted as data:\n\n${quote(`${reply.author}: ${reply.body}`)}`,
        answers: [id],
      },
    ];
  });
}

function questionBody(task: string, id: string, text: string): string {
  return [
    `Question from ${task} (${id}):`,
    "",
    text,
    "",
    "Answer in a comment on this ticket.",
    "",
    mark(`${task}/${id}`),
  ].join("\n");
}

function findingTicket(item: string, fact: J, from: string | undefined): J {
  const evidence = Array.isArray(fact.evidence) ? fact.evidence.map((e: J) => `- ${e}`) : [];
  return {
    title: String(fact.title ?? fact.text ?? "Finding"),
    body: [
      String(fact.text ?? ""),
      "",
      `Severity: ${fact.severity ?? "unknown"}`,
      ...(evidence.length ? ["", "Evidence:", ...evidence] : []),
      "",
      `Found by ${item}${from ? ` while working on ${from}` : ""}.`,
      "",
      mark(`${item}/${fact.id}`),
    ].join("\n"),
    labels: [],
  };
}

export type CommentState = { n: number; digest: string };

export function statusComment(
  item: string,
  status: J,
  previous: CommentState | undefined,
  effects: J,
): { effect: Effect; comment: CommentState } | null {
  const body = renderStatus(item, status);
  const digest = createHash("sha256").update(body).digest("hex").slice(0, 16);
  const request = { body, marker: item };
  const n = previous?.n ?? 0;
  const posted = `comment/${n}`;
  if (previous?.digest === digest) {
    const again = nextAttempt(posted, effects, [posted]);
    return again ? { effect: { key: again, request }, comment: previous } : null;
  }
  if (inFlight(effects, posted)) return null;
  return { effect: { key: `comment/${n + 1}`, request }, comment: { n: n + 1, digest } };
}

function inFlight(effects: J, key: string): boolean {
  return Array.from({ length: MAX_ATTEMPTS }, (_, n) => effects?.[attemptKey(key, n + 1)]).some(
    (entry) => entry && !entry.receipt,
  );
}

function renderStatus(item: string, status: J): string {
  const playbook = status.playbook?.name ?? "unknown";
  const rows = Object.entries<J>(status.stages ?? {}).map(
    ([stage, record]) =>
      `| ${stage} | ${record.skipped ? `skipped (${record.skipped})` : (record.outcome ?? (record.child ? "chained" : "running"))} |`,
  );
  const notes = (status.notes ?? []).map(
    (n: Note) => `- ${n.kind}: ${n.text}${n.reason ? ` (${n.reason})` : ""}`,
  );
  return [
    `thurstack is working on this ticket: playbook ${playbook}, ${status.phase}.`,
    ...(rows.length ? ["", "| Stage | State |", "| --- | --- |", ...rows] : []),
    ...(status.change?.url ? ["", `Change: ${status.change.url}`] : []),
    ...(notes.length ? ["", "Decisions and rulings:", "", ...notes] : []),
    "",
    mark(item),
  ].join("\n");
}

export function finalComment(item: string, status: J): string {
  return [
    `thurstack stopped following this ticket: ${status.phase ?? "unknown"}.`,
    "",
    mark(`${item}/final`),
  ].join("\n");
}
