import { lostWrites } from "./attempts.ts";
import { hasSlot } from "./capacity.ts";
import { itemSource, placement, type ItemSource } from "./item-source.ts";
import {
  LABEL_PARENT,
  LABEL_PLAYBOOK,
  LABEL_REVIEW_SOURCE,
  LABEL_STAGE,
  LABEL_WORKITEM,
  ROUTE_LABEL,
  sourceLabel,
} from "./names.ts";
import {
  freeze,
  holds,
  stepOutputs,
  steps,
  type ChainStep,
  type Frozen,
  type Step,
  type TaskStep,
} from "./playbook.ts";
import {
  condition,
  isDeleting,
  needsAttention,
  read,
  refusedVerb,
  unreadStatus,
  whyUnread,
  type J,
  type Trouble,
} from "./protocol.ts";
import { roundAmendment, roundOf, stageBrief } from "./work-brief.ts";
import {
  finalComment,
  openQuestions,
  postedQuestions,
  statusComment,
  writeBack,
  type Effect,
} from "./write-back.ts";

const FOLLOW_MS = 60_000;
const SOON_MS = 5_000;
const RETAIN_MS = 86_400_000;
const MAX_DEPTH = 4;
const MAX_EFFECTS = 8;
const ROLLOUT_PLAYBOOK = "release";
const TERMINAL = ["Done", "Ended"];
const HEALTHY = "healthy";

type StageRecord = {
  task?: { name: string; uid?: string };
  child?: string;
  childUid?: string;
  outcome?: string;
  outputs?: J;
  skipped?: string;
  nextRoundAt?: number;
};

export function probes(req: J): J[] {
  const me = req.object;
  const observations = req.observations ?? {};
  const name = me.metadata.name;
  const wanted: J[] = [
    { id: "source", type: "object", kind: me.spec.source.kind, name: me.spec.source.name },
    { id: "tasks", type: "list", kind: "Task", labels: { [LABEL_WORKITEM]: name } },
    { id: "children", type: "list", kind: "WorkItem", labels: { [LABEL_PARENT]: name } },
    ...(me.spec.playbook && !me.status?.playbook && !isDeleting(me)
      ? [
          {
            id: "playbook",
            type: "plugin",
            request: { op: "readPlaybook", name: me.spec.playbook },
          },
        ]
      : []),
    ...(waitsForRollout(me) && me.spec.change?.changeRequest
      ? [
          {
            id: "changeRequest",
            type: "object",
            kind: "ChangeRequest",
            name: me.spec.change.changeRequest,
          },
        ]
      : []),
  ].filter((probe) => !(probe.id in observations));
  if (wanted.length || isDeleting(me)) return wanted;

  const sourceRead = read(observations.source);
  const tasks = read<J[]>(observations.tasks);
  if (!sourceRead.ok || !sourceRead.value || !tasks.ok) return [];
  const source = itemSource(sourceRead.value);
  const more: J[] = [];
  if (tasks.value.some((task) => !task.spec?.dispatch && !isDeleting(task))) {
    more.push({
      id: "queue",
      type: "list",
      kind: "Task",
      labels: { [sourceLabel(source.kind)]: source.name },
    });
  }
  if (me.spec.ticket && source.tracker && postedQuestions(tasks.value, me.status?.effects).length) {
    more.push({
      id: "comments",
      type: "plugin",
      request: { op: "readComments", tracker: source.tracker, ticket: me.spec.ticket.key },
    });
  }
  const merged = mergedHead(observations);
  if (waitsForRollout(me) && source.platform && merged !== undefined) {
    more.push({
      id: "rollout",
      type: "plugin",
      request: {
        op: "whereRuns",
        platform: source.platform,
        change: { url: me.spec.change?.url ?? "", head: merged },
      },
    });
  }
  return more.filter((probe) => !(probe.id in observations));
}

export function reconcile(req: J): J {
  const me = req.object;
  const observations = req.observations ?? {};
  const now = Number(req.now);
  const sourceRead = read(observations.source);
  const tasksRead = read<J[]>(observations.tasks);
  const childrenRead = read<J[]>(observations.children);

  if (isDeleting(me)) return finalize(me, sourceRead, tasksRead, childrenRead, now);
  if (!sourceRead.ok || !tasksRead.ok || !childrenRead.ok) {
    const why = whyUnread(sourceRead, tasksRead, childrenRead);
    return { status: unreadStatus(me, "Reading", why, now), notBefore: now + FOLLOW_MS };
  }
  if (!sourceRead.value || isDeleting(sourceRead.value)) return { delete: true };

  const source = itemSource(sourceRead.value);
  const old = me.status ?? {};
  const status: J = {
    phase: old.phase ?? "Reading",
    observedGeneration: me.metadata.generation,
    playbook: old.playbook ?? null,
    step: old.step ?? 0,
    stages: structuredClone(old.stages ?? {}),
    outputs: { ...me.spec.handoff, ...old.outputs },
    change: old.change ?? me.spec.change ?? null,
    notes: old.notes ?? [],
    sent: old.sent ?? [],
    ...(old.comment ? { comment: old.comment } : {}),
    ...(old.rollout ? { rollout: old.rollout } : {}),
    ...(old.endedAt ? { endedAt: old.endedAt } : {}),
    ...(old.reason ? { reason: old.reason } : {}),
    conditions: old.conditions ?? [],
  };
  const plan: J = { status, notBefore: now + FOLLOW_MS };
  const tasks = tasksRead.value.filter((task) => !isDeleting(task));
  const ctx: Context = {
    me,
    source,
    status,
    plan,
    tasks,
    children: childrenRead.value,
    observations,
    now,
  };

  if (!status.playbook && me.spec.skill) status.playbook = skillPlan(me.spec.skill);
  if (!status.playbook) {
    const contract = read(observations.playbook);
    const frozen = contract.ok ? freeze(contract.value, source.settings) : { error: contract.why };
    if ("error" in frozen) {
      status.phase = "Reading";
      status.conditions = conditions(ctx, old, {
        reason: "PlaybookUnreadable",
        message: frozen.error,
      });
      return plan;
    }
    status.playbook = frozen;
  }

  recordChange(status, tasks);
  if (!TERMINAL.includes(status.phase)) advance(ctx);

  const back = writeBack({
    item: me.metadata.name,
    ticket: me.spec.ticket,
    source,
    tasks,
    comments: observations.comments,
    effects: old.effects,
    sent: status.sent,
    notes: status.notes,
  });
  status.notes = back.notes;
  if (back.appends.length) plan.appends = back.appends;
  if (
    !TERMINAL.includes(status.phase) &&
    openQuestions(tasks).length &&
    status.phase === "Running"
  ) {
    status.phase = "Asking";
  }
  const effects: Effect[] = [...back.effects];
  if (me.spec.ticket && source.tracker) {
    const update = statusComment(me.metadata.name, status, old.comment, old.effects);
    if (update) {
      effects.push({
        key: update.effect.key,
        request: {
          op: "comment",
          tracker: source.tracker,
          ticket: me.spec.ticket.key,
          ...update.effect.request,
        },
      });
      status.comment = update.comment;
    }
  }
  if (effects.length) {
    plan.effects = effects.slice(0, MAX_EFFECTS);
    status.sent = [...status.sent, ...plan.effects.map((e: Effect) => e.key)].slice(-200);
    if (effects.length > MAX_EFFECTS) plan.notBefore = now + SOON_MS;
    const commentKept = plan.effects.some((e: Effect) => e.key.startsWith("comment/"));
    if (!commentKept && old.comment) status.comment = old.comment;
  }

  if (TERMINAL.includes(status.phase)) retire(ctx);
  status.conditions = conditions(ctx, old);
  return plan;
}

type Context = {
  me: J;
  source: ItemSource;
  status: J;
  plan: J;
  tasks: J[];
  children: J[];
  observations: J;
  now: number;
};

function advance(ctx: Context) {
  const { status } = ctx;
  const all = steps(status.playbook as Frozen);
  for (;;) {
    const step = all[status.step];
    if (!step) return end(ctx, "Done");
    const record: StageRecord = (status.stages[step.id] ??= {});
    if (!record.task && !record.child && holds(stepCondition(step), status.outputs) === false) {
      record.skipped = "when";
      status.step++;
      continue;
    }
    const moved = step.kind === "chain" ? chain(ctx, step, record) : runTask(ctx, step, record);
    if (!moved) return;
    status.step++;
  }
}

function stepCondition(step: Step): string | undefined {
  return step.kind === "chain" ? step.when : undefined;
}

function chain(ctx: Context, step: ChainStep, record: StageRecord): boolean {
  const { me, status } = ctx;
  const name = `${me.metadata.name}-${step.id}`;
  if (!record.child) {
    if ((me.spec.depth ?? 0) + 1 > MAX_DEPTH) {
      end(ctx, "Ended", "TooDeep");
      return false;
    }
    push(ctx.plan, "creates", childItem(ctx, step, name));
    record.child = name;
    status.phase = "Waiting";
    return false;
  }
  const child = ctx.children.find((c) => c.metadata?.name === name);
  if (!child) {
    if (record.childUid) {
      end(ctx, "Ended", "ChildGone");
      return false;
    }
    push(ctx.plan, "creates", childItem(ctx, step, name));
    status.phase = "Waiting";
    return false;
  }
  record.childUid = child.metadata.uid;
  if (child.status?.phase === "Done") {
    record.outcome = "shipped";
    record.outputs = child.status.outputs ?? {};
    Object.assign(status.outputs, record.outputs);
    return true;
  }
  if (child.status?.phase === "Ended") {
    end(ctx, "Ended", `Child${child.status.reason ?? "Ended"}`);
    return false;
  }
  status.phase = "Waiting";
  return false;
}

function childItem(ctx: Context, step: ChainStep, name: string): J {
  const { me, status, source } = ctx;
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "WorkItem",
    metadata: {
      name,
      labels: { [sourceLabel(source.kind)]: source.name, [LABEL_PARENT]: me.metadata.name },
    },
    spec: {
      source: me.spec.source,
      playbook: step.playbook,
      input: me.spec.input,
      ...(me.spec.ticket ? { ticket: me.spec.ticket } : {}),
      workspace: me.spec.workspace,
      parent: me.metadata.name,
      depth: (me.spec.depth ?? 0) + 1,
      ...(status.change ? { change: status.change } : {}),
      handoff: status.outputs,
    },
  };
}

function runTask(ctx: Context, step: TaskStep, record: StageRecord): boolean {
  const { me, status, now } = ctx;
  const name = `${me.metadata.name}-${step.id}`;
  const rollout = isRolloutStep(me, status);
  if (!record.task) {
    if (followsChange(me) && !rolloutReady(ctx)) return false;
    push(ctx.plan, "creates", stageTask(ctx, step, name));
    record.task = { name };
    status.phase = "Queued";
    return false;
  }
  const task = ctx.tasks.find((t) => t.metadata?.name === name);
  if (!task) {
    if (record.task.uid) {
      end(ctx, "Ended", "TaskGone");
      return false;
    }
    push(ctx.plan, "creates", stageTask(ctx, step, name));
    status.phase = "Queued";
    return false;
  }
  record.task = { name, uid: task.metadata.uid };
  if (!task.spec?.dispatch) {
    const queue = read<J[]>(ctx.observations.queue);
    status.phase = "Queued";
    if (queue.ok && hasSlot(queue.value, task, ctx.source.maxActive)) {
      push(ctx.plan, "patches", {
        kind: "Task",
        name,
        uid: task.metadata.uid,
        spec: { dispatch: true },
      });
    }
    return false;
  }
  const result = task.status?.result;
  if (!result || Number(result.generation) !== Number(task.metadata.generation)) {
    status.phase = task.status?.phase === "Stalled" ? "Blocked" : "Running";
    return false;
  }
  record.outcome = result.outcome;
  if (result.outcome === "shipped") {
    if (rollout && soakMore(ctx, task, record, result.outputs ?? {})) return false;
    delete record.nextRoundAt;
    record.outputs = result.outputs ?? {};
    Object.assign(status.outputs, record.outputs);
    return true;
  }
  if (result.outcome === "not-applicable") {
    if (step.stages[0]!.when) {
      record.skipped = "not-applicable";
      return true;
    }
    end(ctx, "Ended", "NotApplicable");
    return false;
  }
  status.phase = "Blocked";
  return false;
}

function soakMore(ctx: Context, task: J, record: StageRecord, outputs: J): boolean {
  const { status, now, source } = ctx;
  const rounds = source.release.rounds;
  const round = roundOf(task);
  const verdict = String(outputs.verdict ?? "")
    .trim()
    .toLowerCase();
  if (round >= rounds || !verdict.startsWith(HEALTHY)) return false;
  const interval = Math.floor(source.release.soakMs / Math.max(1, rounds - 1));
  record.nextRoundAt ??= now + interval;
  status.phase = "Soaking";
  if (now < record.nextRoundAt) {
    ctx.plan.notBefore = record.nextRoundAt;
    return true;
  }
  push(ctx.plan, "amends", {
    task: task.metadata.name,
    uid: task.metadata.uid,
    ...roundAmendment(round + 1, rounds),
    ifGeneration: task.metadata.generation,
  });
  delete record.nextRoundAt;
  return true;
}

function stageTask(ctx: Context, step: TaskStep, name: string): J {
  const { me, status, source } = ctx;
  const where = placement(source, step.id);
  const earlier = Object.entries<StageRecord>(status.stages)
    .filter(([, record]) => record.outputs && Object.keys(record.outputs).length)
    .map(([stage, record]) => ({ stage, outputs: record.outputs }));
  if (me.spec.handoff && Object.keys(me.spec.handoff).length) {
    earlier.unshift({ stage: me.spec.parent ?? "handoff", outputs: me.spec.handoff });
  }
  const settings = step.reviewSource
    ? { ...source.settings, review: { ...source.settings.review, mode: "task" } }
    : source.settings;
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "Task",
    metadata: {
      name,
      labels: {
        [LABEL_WORKITEM]: me.metadata.name,
        [LABEL_STAGE]: step.id,
        ...(me.spec.playbook ? { [LABEL_PLAYBOOK]: me.spec.playbook } : {}),
        [sourceLabel(source.kind)]: source.name,
        ...(source.route ? { [ROUTE_LABEL]: source.route } : {}),
        ...(step.reviewSource ? { [LABEL_REVIEW_SOURCE]: step.reviewSource } : {}),
      },
    },
    spec: {
      ...(where.taskConfig ? { configRef: { name: where.taskConfig } } : {}),
      ...(where.host ? { host: where.host } : {}),
      brief: stageBrief({
        item: me.metadata.name,
        playbook: me.spec.playbook,
        skill: me.spec.skill,
        step,
        settings,
        input: me.spec.input,
        earlier,
        facts: isRolloutStep(me, status) ? rolloutFacts(ctx) : [],
      }),
      workspace: me.spec.workspace,
      dispatch: false,
      outputs: stepOutputs(step),
      ...(source.readyPolicy !== undefined
        ? { forge: { draft: { policy: source.readyPolicy } } }
        : {}),
    },
  };
}

function skillPlan(skill: string): Frozen {
  return { name: skill, group: "skill", stages: [{ id: skill, skill, mode: "task", outputs: {} }] };
}

function isRolloutStep(me: J, status: J): boolean {
  return me.spec.playbook === ROLLOUT_PLAYBOOK && status.step === 0;
}

function followsChange(me: J): boolean {
  return me.spec.playbook === ROLLOUT_PLAYBOOK && !!me.spec.change?.changeRequest;
}

function waitsForRollout(me: J): boolean {
  return (
    followsChange(me) &&
    (me.status?.step ?? 0) === 0 &&
    !me.status?.stages?.[me.status?.playbook?.stages?.[0]?.id]?.task &&
    !TERMINAL.includes(me.status?.phase)
  );
}

function mergedHead(observations: J): string | null | undefined {
  const cr = read(observations.changeRequest);
  if (!cr.ok || !cr.value || cr.value.status?.state?.value !== "merged") return undefined;
  return cr.value.status?.head?.id ?? null;
}

function rolloutReady(ctx: Context): boolean {
  const { status, source, observations, now } = ctx;
  const cr = read(observations.changeRequest);
  const state = cr.ok ? cr.value?.status?.state?.value : undefined;
  if (cr.ok && (!cr.value || state === "closed")) {
    end(ctx, "Ended", "ChangeClosed");
    return false;
  }
  if (state !== "merged") {
    status.phase = "Merging";
    return false;
  }
  if (!source.platform) return true;
  const rollout = read<{ deployments: { environment: string; version: string }[] }>(
    observations.rollout,
  );
  ctx.plan.notBefore = now + source.release.pollMs;
  status.phase = "Rollout";
  if (!rollout.ok) return false;
  const deployments = rollout.value.deployments;
  const reached = new Set(deployments.map((d) => d.environment));
  const wanted = source.release.environments;
  const ready = wanted.length ? wanted.every((env) => reached.has(env)) : reached.size > 0;
  status.rollout = { deployments, checkedAt: now };
  return ready;
}

function rolloutFacts(ctx: Context): string[] {
  const { me, status, source } = ctx;
  const where = (status.rollout?.deployments ?? []).map((d: J) => `${d.environment}: ${d.version}`);
  return [
    ...(me.spec.change?.url ? [`The change ${me.spec.change.url} is merged.`] : []),
    ...(where.length ? [`It runs in ${where.join(", ")}.`] : []),
    `Round 1 of ${source.release.rounds} of the release check; each later round arrives as an amendment.`,
  ];
}

function recordChange(status: J, tasks: J[]) {
  for (const task of tasks) {
    const declared = (task.status?.declared ?? []).filter(
      (fact: J) => fact?.kind === "ChangeRequest" && fact.name,
    );
    const last = declared.at(-1);
    if (last) status.change = { url: String(last.url), changeRequest: String(last.name) };
  }
}

function end(ctx: Context, phase: "Done" | "Ended", reason?: string) {
  ctx.status.phase = phase;
  ctx.status.endedAt ??= ctx.now;
  if (reason) ctx.status.reason = reason;
}

function retire(ctx: Context) {
  const { me, status, tasks, now } = ctx;
  for (const task of tasks) {
    push(ctx.plan, "deletes", { kind: "Task", name: task.metadata.name, uid: task.metadata.uid });
  }
  ctx.plan.notBefore = now + FOLLOW_MS * 10;
  const retained = now - Number(status.endedAt ?? now) >= RETAIN_MS;
  if (me.spec.source.kind === "MonitorSource" && !me.spec.parent && retained && !tasks.length) {
    ctx.plan.delete = true;
  }
}

function lostWriteBack(ctx: Context, old: J): Trouble | null {
  const open = new Set(openQuestions(ctx.tasks).map((question) => question.key("question")));
  const lost = lostWrites(old.effects).filter(({ key }) => {
    if (key.startsWith("question/")) return open.has(key);
    if (key.startsWith("comment/")) return key === `comment/${ctx.status.comment?.n}`;
    return true;
  });
  if (!lost.length) return null;
  const more = lost.length > 1 ? ` (and ${lost.length - 1} more)` : "";
  return { reason: "WriteBackFailed", message: `${lost[0]!.key}: ${lost[0]!.why}${more}` };
}

function conditions(ctx: Context, old: J, unreadable?: Trouble) {
  const { status, tasks, now } = ctx;
  const stalled = tasks.some(
    (task) =>
      task.status?.phase === "Stalled" ||
      (task.status?.conditions ?? []).some(
        (c: J) => c.type === "NeedsAttention" && c.status === "True",
      ),
  );
  const stage =
    status.phase === "Blocked"
      ? "StageNotShipped"
      : status.phase === "Ended"
        ? (status.reason ?? "Ended")
        : stalled
          ? "TaskNeedsAttention"
          : null;
  const waitingOn =
    status.phase === "Asking"
      ? (ctx.me.spec.ticket?.url ??
        (ctx.source.route ? `route ${ctx.source.route}` : "the Gateway"))
      : "";
  return [
    condition(old.conditions, "Done", status.phase === "Done", status.phase, "", now),
    needsAttention(
      old.conditions,
      [
        unreadable,
        stage && { reason: stage, message: "" },
        lostWriteBack(ctx, old),
        refusedVerb(ctx.me),
      ],
      now,
    ),
    condition(
      old.conditions,
      "WaitingOnPerson",
      !!waitingOn,
      waitingOn ? "Question" : "None",
      waitingOn,
      now,
    ),
  ];
}

function finalize(me: J, sourceRead: J, tasksRead: J, childrenRead: J, now: number): J {
  if (!tasksRead.ok || !childrenRead.ok) return { notBefore: now + SOON_MS };
  const live = (objects: J[]) => objects.filter((o) => !isDeleting(o));
  const deletes = [
    ...live(tasksRead.value).map((t: J) => ({
      kind: "Task",
      name: t.metadata.name,
      uid: t.metadata.uid,
    })),
    ...live(childrenRead.value).map((c: J) => ({
      kind: "WorkItem",
      name: c.metadata.name,
      uid: c.metadata.uid,
    })),
  ];
  const source = sourceRead.ok && sourceRead.value ? itemSource(sourceRead.value) : null;
  const wantsComment = !!(source?.tracker && me.spec.ticket && !me.spec.parent);
  const effect = me.status?.effects?.["comment/final"];
  const plan: J = { notBefore: now + SOON_MS };
  if (deletes.length) plan.deletes = deletes;
  if (wantsComment && !effect) {
    plan.effects = [
      {
        key: "comment/final",
        request: {
          op: "comment",
          tracker: source!.tracker,
          ticket: me.spec.ticket.key,
          body: finalComment(me.metadata.name, me.status ?? {}),
          marker: null,
        },
      },
    ];
  }
  const gone = tasksRead.value.length === 0 && childrenRead.value.length === 0;
  const commented = !wantsComment || !!effect?.receipt;
  if (gone && commented) return { removeFinalizer: true };
  return plan;
}

function push(plan: J, verb: string, entry: J) {
  (plan[verb] ??= []).push(entry);
}
