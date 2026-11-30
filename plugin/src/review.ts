import { hasSlot } from "./capacity.ts";
import { REVIEW_OUTPUTS, headAmendment, headOfAmendment, reviewBrief } from "./brief.ts";
import { FROM_PLUGIN, LABEL_REVIEW, LABEL_SOURCE, ROUTE_LABEL, changeKey } from "./names.ts";
import {
  condition,
  isDeleting,
  needsAttention,
  read,
  refusedVerb,
  unreadStatus,
  whyUnread,
  withConditions,
  type J,
} from "./protocol.ts";
import { sourceSpec, type SourceSpec } from "./source-spec.ts";

const FOLLOW_MS = 60_000;
const RETIRE_MS = 15_000;

type Change = { open: true; head: string | null; listed: boolean } | { open: false; why: string };

export function probes(req: J): J[] {
  const me = req.object;
  const observations = req.observations ?? {};
  const wanted: J[] = [
    { id: "source", type: "object", kind: "ReviewSource", name: me.spec.source },
    { id: "task", type: "object", kind: "Task", name: me.metadata.name },
    ...(me.spec.changeRequest
      ? [
          {
            id: "changeRequest",
            type: "object",
            kind: "ChangeRequest",
            name: me.spec.changeRequest,
          },
        ]
      : []),
  ].filter((probe) => !(probe.id in observations));
  if (wanted.length) return wanted;

  const task = read(observations.task);
  const source = read(observations.source);
  const waitsForDispatch = task.ok && task.value && !task.value.spec?.dispatch;
  const byPolicy = source.ok && source.value && dispatchesByPolicy(sourceSpec(source.value.spec));
  if (!waitsForDispatch || !byPolicy || isDeleting(me) || "queue" in observations) return [];
  return [{ id: "queue", type: "list", kind: "Task", labels: { [LABEL_SOURCE]: me.spec.source } }];
}

export function reconcile(req: J): J {
  const me = req.object;
  const observations = req.observations ?? {};
  const now = Number(req.now);
  const source = read(observations.source);
  const taskRead = read(observations.task);

  if (isDeleting(me)) {
    if (taskRead.ok && !taskRead.value) return { removeFinalizer: true };
    return { ...deleteTask(taskRead.ok ? taskRead.value : null), notBefore: now + RETIRE_MS };
  }
  const changeRequest = me.spec.changeRequest ? read(observations.changeRequest) : null;
  if (!source.ok || !taskRead.ok || (changeRequest && !changeRequest.ok)) {
    const why = whyUnread(source, taskRead, changeRequest);
    return { status: unreadStatus(me, "Queued", why, now), notBefore: now + FOLLOW_MS };
  }

  const old = me.status ?? {};
  const task = taskRead.value;
  const status: J = {
    phase: old.phase ?? "Queued",
    observedGeneration: me.metadata.generation,
    head: old.head ?? null,
    task: old.task ?? null,
    reviewed: old.reviewed ?? null,
    ...(old.seenAt ? { seenAt: old.seenAt } : {}),
    ...(old.cancelledHead ? { cancelledHead: old.cancelledHead } : {}),
    conditions: old.conditions ?? [],
  };

  const retire = (why: string): J => {
    if (old.phase === "Retiring" && !task) return { delete: true };
    status.phase = "Retiring";
    status.conditions = withConditions(old.conditions, [
      condition(old.conditions, "Retiring", true, why, "", now),
    ]);
    return { status, ...deleteTask(task), notBefore: now + RETIRE_MS };
  };

  if (!source.value || isDeleting(source.value)) return retire("SourceGone");
  if (old.phase === "Retiring") return retire(retiringReason(old));
  const change = changeOf(me, source.value, changeRequest?.ok ? changeRequest.value : undefined);
  if (!change.open) return retire(change.why);

  if (change.listed) status.seenAt = now;
  if (change.head) status.head = change.head;
  const head: string | null = status.head;
  const plan: J = { status, notBefore: now + FOLLOW_MS };
  const spec = sourceSpec(source.value.spec);
  if (!head) return finish(plan, old, "Queued", now);
  if (spec.suspend) return followOnly(plan, old, status, task, now);

  if (!task) {
    if (old.task?.uid) {
      status.cancelledHead = old.task.head ?? head;
      status.task = null;
    }
    if (status.cancelledHead === head) return finish(plan, old, "Cancelled", now);
    plan.creates = [reviewTask(me, spec, head)];
    status.task = { name: me.metadata.name, head };
    return finish(plan, old, "Queued", now);
  }
  if (isDeleting(task)) return finish(plan, old, status.phase, now);

  status.task = { name: task.metadata.name, uid: task.metadata.uid, head: old.task?.head ?? head };
  recordResult(status, task, now);
  const asked = askedHeads(task, status.task.head);
  if (!asked.some((entry) => entry.head === head)) {
    plan.amends = [
      {
        task: task.metadata.name,
        uid: task.metadata.uid,
        ...headAmendment(head),
        ifGeneration: task.metadata.generation,
      },
    ];
  }
  if (!task.spec?.dispatch) {
    if (spec.dispatch.by === "person") return finish(plan, old, "Queued", now, task);
    const queue = read<J[]>(observations.queue);
    if (!queue.ok || !hasSlot(queue.value, task, spec.capacity.maxActive)) {
      return finish(plan, old, "Queued", now, task);
    }
    plan.patches = [
      { kind: "Task", name: task.metadata.name, uid: task.metadata.uid, spec: { dispatch: true } },
    ];
  }
  const reviewedNow = !plan.amends && status.reviewed?.head === head;
  return finish(plan, old, reviewedNow ? "Reviewed" : "Reviewing", now, task);
}

function dispatchesByPolicy(spec: SourceSpec): boolean {
  return spec.dispatch.by === "policy" && !spec.suspend;
}

function followOnly(plan: J, old: J, status: J, task: J | null, now: number): J {
  if (task && !isDeleting(task)) {
    status.task = {
      name: task.metadata.name,
      uid: task.metadata.uid,
      head: old.task?.head ?? status.head,
    };
    recordResult(status, task, now);
  }
  return finish(plan, old, status.phase, now, task ?? undefined);
}

function changeOf(me: J, source: J, changeRequest: J | undefined): Change {
  if (me.spec.changeRequest) {
    if (!changeRequest) return { open: false, why: "ChangeRequestGone" };
    const state = changeRequest.status?.state?.value;
    if (state === "merged" || state === "closed") return { open: false, why: "ChangeClosed" };
    return { open: true, head: changeRequest.status?.head?.id ?? null, listed: false };
  }
  const { project, number } = me.spec.change;
  const entry = source.status?.changes?.[changeKey(project, number)];
  if (entry) return { open: true, head: entry.head, listed: true };
  const repository = source.status?.repositories?.[project];
  if (!repository) return { open: false, why: "OutOfScope" };
  if ((repository.listedAt ?? 0) > (me.status?.seenAt ?? 0)) {
    return { open: false, why: "ChangeClosed" };
  }
  return { open: true, head: null, listed: false };
}

function reviewTask(me: J, spec: SourceSpec, head: string): J {
  const name = me.metadata.name;
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "Task",
    metadata: {
      name,
      labels: {
        [LABEL_SOURCE]: me.spec.source,
        [LABEL_REVIEW]: name,
        ...(spec.route ? { [ROUTE_LABEL]: spec.route } : {}),
      },
    },
    spec: {
      ...(spec.taskConfig ? { configRef: { name: spec.taskConfig } } : {}),
      brief: reviewBrief(me.spec.change.url, head, spec.review),
      workspace: me.spec.workspace,
      dispatch: false,
      outputs: REVIEW_OUTPUTS,
    },
  };
}

function askedHeads(task: J, briefedHead: string): { generation: number; head: string }[] {
  const amended = (task.spec?.amendments ?? []).flatMap((amendment: J) => {
    const head = amendment.from === FROM_PLUGIN ? headOfAmendment(amendment.reason) : null;
    return head ? [{ generation: Number(amendment.generation ?? 0), head }] : [];
  });
  return [{ generation: 0, head: briefedHead }, ...amended];
}

function recordResult(status: J, task: J, now: number) {
  const result = task.status?.result;
  if (!result || status.lastResult?.generation === result.generation) return;
  const head = askedHeads(task, status.task.head)
    .filter((entry) => entry.generation <= result.generation)
    .at(-1)!.head;
  const entry = {
    head,
    generation: result.generation,
    outcome: result.outcome,
    verdict: result.outputs?.verdict,
    confidence: result.outputs?.confidence,
    at: now,
  };
  status.lastResult = entry;
  if (result.outcome === "shipped") status.reviewed = entry;
}

function finish(plan: J, old: J, phase: string, now: number, task?: J): J {
  const status = plan.status;
  status.phase = phase;
  const stuck = task?.status?.phase === "Stalled" || hasAttention(task);
  const notShipped =
    status.lastResult && status.lastResult.outcome !== "shipped" && !plan.amends
      ? `the last result was ${status.lastResult.outcome}`
      : "";
  const reviewed = status.reviewed?.head != null && status.reviewed.head === status.head;
  status.conditions = [
    condition(old.conditions, "Reviewed", reviewed, reviewed ? "HeadReviewed" : "NotYet", "", now),
    needsAttention(
      old.conditions,
      [
        stuck && {
          reason: "TaskNeedsAttention",
          message: `Task ${task.metadata.name} needs a person`,
        },
        !!notShipped && { reason: "ResultNotShipped", message: notShipped },
        refusedVerb({ status: old }),
      ],
      now,
    ),
  ];
  return plan;
}

function hasAttention(task: J | undefined): boolean {
  return (task?.status?.conditions ?? []).some(
    (c: J) => c.type === "NeedsAttention" && c.status === "True",
  );
}

function deleteTask(task: J | null): J {
  if (!task || isDeleting(task)) return {};
  return { deletes: [{ kind: "Task", name: task.metadata.name, uid: task.metadata.uid }] };
}

function retiringReason(old: J): string {
  return old.conditions?.find((c: J) => c.type === "Retiring")?.reason ?? "Retiring";
}
