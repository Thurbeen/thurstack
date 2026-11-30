import { LABEL_MONITOR_SOURCE, shortHash, slug } from "./names.ts";
import type { Alert } from "./ports/alerts.ts";
import type { Version } from "./ports/platform.ts";
import { condition, isDeleting, read, type J } from "./protocol.ts";

const DEFAULT_ALERTS_POLL_MS = 60_000;
const DEFAULT_VERSIONS_POLL_MS = 300_000;
const MAX_CREATES = 20;
const SOON_MS = 5_000;
const TERMINAL = ["Done", "Ended"];

type Polled = { alerts?: number; versions?: number };

export function probes(req: J): J[] {
  const me = req.object;
  const observations = req.observations ?? {};
  if (!("items" in observations)) {
    return [
      {
        id: "items",
        type: "list",
        kind: "WorkItem",
        labels: { [LABEL_MONITOR_SOURCE]: me.metadata.name },
      },
    ];
  }
  const now = Number(req.now);
  const polled: Polled = me.status?.polledAt ?? {};
  const wanted: J[] = [];
  if (me.spec.alerts && isDue(polled.alerts, alertsPoll(me), now)) {
    wanted.push({
      id: "alerts",
      type: "plugin",
      request: { op: "listAlerts", alerts: me.spec.alerts },
    });
  }
  if (me.spec.platform && isDue(polled.versions, versionsPoll(me), now)) {
    wanted.push({
      id: "versions",
      type: "plugin",
      request: {
        op: "listVersions",
        platform: me.spec.platform,
        scopes: me.spec.scopes.map((scope: J) => scope.name),
      },
    });
  }
  return wanted.filter((probe) => !(probe.id in observations));
}

export function reconcile(req: J): J {
  const me = req.object;
  const observations = req.observations ?? {};
  const now = Number(req.now);
  const old = me.status ?? {};
  const status: J = {
    phase: "Watching",
    observedGeneration: me.metadata.generation,
    polledAt: { ...old.polledAt },
    alerts: old.alerts ?? {},
    versions: old.versions ?? {},
    ...(old.nextSweepAt ? { nextSweepAt: old.nextSweepAt } : {}),
    ...(old.sweeps ? { sweeps: old.sweeps } : {}),
    conditions: old.conditions ?? [],
  };
  const items = read<J[]>(observations.items);
  if (!items.ok) {
    status.conditions = [
      condition(old.conditions, "NeedsAttention", true, "StoreUnknown", items.why, now),
    ];
    return { status, notBefore: now + DEFAULT_ALERTS_POLL_MS };
  }
  const creates: J[] = [];
  const problems: { reason: string; why: string }[] = [];

  if (me.spec.sweep) sweep(me, status, items.value, creates, now);
  if (observations.alerts) {
    status.polledAt.alerts = now;
    const alerts = read<{ alerts: Alert[] }>(observations.alerts);
    if (alerts.ok)
      status.alerts = firingAlerts(me, status.alerts, alerts.value.alerts, creates, now);
    else problems.push({ reason: "AlertsUnknown", why: alerts.why });
  }
  if (observations.versions) {
    status.polledAt.versions = now;
    const versions = read<{ versions: Version[] }>(observations.versions);
    if (versions.ok) newVersions(me, status.versions, versions.value.versions, creates);
    else problems.push({ reason: "VersionsUnknown", why: versions.why });
  }

  status.conditions = [
    condition(
      old.conditions,
      "NeedsAttention",
      problems.length > 0,
      problems[0]?.reason ?? "None",
      problems.map((p) => p.why).join("; "),
      now,
    ),
  ];
  const plan: J = { status, notBefore: nextPass(me, status, now) };
  if (creates.length) plan.creates = creates.slice(0, MAX_CREATES);
  if (creates.length > MAX_CREATES) plan.notBefore = now + SOON_MS;
  return plan;
}

function sweep(me: J, status: J, items: J[], creates: J[], now: number) {
  if (now < (status.nextSweepAt ?? now)) return;
  const sweeps = { started: 0, ...status.sweeps };
  status.nextSweepAt = now + me.spec.sweep.everyMs;
  status.sweeps = sweeps;
  const running = items.some(
    (item) =>
      !isDeleting(item) &&
      item.spec?.playbook === "health-sweep" &&
      !item.spec?.parent &&
      !TERMINAL.includes(item.status?.phase),
  );
  if (running) {
    sweeps.skipped = (sweeps.skipped ?? 0) + 1;
    return;
  }
  sweeps.started += 1;
  creates.push(
    newItem(me, `sweep-${slug(me.metadata.name)}-${sweeps.started}`, "health-sweep", {
      title: `Health sweep ${sweeps.started} of ${me.metadata.name}`,
      text: scopesText(me.spec.scopes),
    }),
  );
}

function firingAlerts(me: J, known: J, alerts: Alert[], creates: J[], now: number): J {
  const firing: J = {};
  for (const alert of alerts) {
    if (firing[alert.key]) continue;
    if (known[alert.key]) {
      firing[alert.key] = known[alert.key];
      continue;
    }
    const item = `alert-${slug(me.metadata.name, 20)}-${shortHash(alert.key)}-${now.toString(36)}`;
    creates.push(newItem(me, item, "alert", alertInput(alert)));
    firing[alert.key] = { item, since: now };
  }
  return firing;
}

function newVersions(me: J, versions: J, observed: Version[], creates: J[]) {
  for (const version of observed) {
    const id = `${version.service}/${version.environment}`;
    const before = versions[id];
    versions[id] = version.version;
    if (!before || before === version.version) continue;
    const item = `release-${slug(me.metadata.name, 20)}-${shortHash(`${id}@${version.version}`)}`;
    creates.push(newItem(me, item, "release", releaseInput(version, before)));
  }
}

function newItem(me: J, name: string, playbook: string, input: J): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "WorkItem",
    metadata: { name, labels: { [LABEL_MONITOR_SOURCE]: me.metadata.name } },
    spec: {
      source: { kind: "MonitorSource", name: me.metadata.name },
      playbook,
      input,
      workspace: me.spec.workspace ?? [],
      depth: 0,
    },
  };
}

function scopesText(scopes: J[]): string {
  return scopes
    .map((scope) =>
      [`Scope ${scope.name}`, ...(scope.objectives ?? []).map((o: string) => `- ${o}`)].join("\n"),
    )
    .join("\n\n");
}

function alertInput(alert: Alert): J {
  return {
    title: alert.title,
    text: [`Alert ${alert.key}, severity ${alert.severity}.`, "", alert.text].join("\n"),
  };
}

function releaseInput(version: Version, before: string): J {
  return {
    title: `${version.service} ${version.version} in ${version.environment}`,
    text: [
      `${version.service} runs ${version.version} in ${version.environment}; it was ${before}.`,
      ...(version.notes ? ["", "Release notes:", "", version.notes] : []),
    ].join("\n"),
  };
}

function nextPass(me: J, status: J, now: number): number {
  const due: number[] = [];
  if (me.spec.sweep) due.push(status.nextSweepAt);
  if (me.spec.alerts) due.push((status.polledAt.alerts ?? now) + alertsPoll(me));
  if (me.spec.platform) due.push((status.polledAt.versions ?? now) + versionsPoll(me));
  return due.length ? Math.max(now + 1000, Math.min(...due)) : now + DEFAULT_VERSIONS_POLL_MS;
}

function isDue(last: number | undefined, pollMs: number, now: number): boolean {
  return now - (last ?? 0) >= pollMs;
}

const alertsPoll = (me: J) => me.spec.alerts?.pollMs ?? DEFAULT_ALERTS_POLL_MS;
const versionsPoll = (me: J) => me.spec.platform?.pollMs ?? DEFAULT_VERSIONS_POLL_MS;
