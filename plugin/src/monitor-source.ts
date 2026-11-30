import { LABEL_MONITOR_SOURCE, shortHash, slug } from "./names.ts";
import type { Alert } from "./ports/alerts.ts";
import type { Version } from "./ports/platform.ts";
import { isDeleting, needsAttention, read, refusedVerb, type J, type Trouble } from "./protocol.ts";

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
    ...(old.releases ? { releases: old.releases } : {}),
    conditions: old.conditions ?? [],
  };
  const items = read<J[]>(observations.items);
  if (!items.ok) {
    status.conditions = [
      needsAttention(old.conditions, [{ reason: "StoreUnknown", message: items.why }], now),
    ];
    return { status, notBefore: now + DEFAULT_ALERTS_POLL_MS };
  }
  const creates = new Creates(items.value);
  const problems: Trouble[] = [];

  if (me.spec.sweep) sweep(me, status, creates, now);
  if (observations.alerts) {
    status.polledAt.alerts = now;
    const alerts = read<{ alerts: Alert[] }>(observations.alerts);
    if (alerts.ok) {
      status.alerts = firingAlerts(me, status.alerts, alerts.value.alerts, creates, now);
    } else {
      problems.push({ reason: "AlertsUnknown", message: alerts.why });
    }
  }
  status.releases = pendingReleases(me, old.releases ?? {}, creates);
  if (observations.versions) {
    status.polledAt.versions = now;
    const versions = read<{ versions: Version[] }>(observations.versions);
    if (versions.ok) {
      newVersions(me, status, versions.value.versions, creates);
    } else {
      problems.push({ reason: "VersionsUnknown", message: versions.why });
    }
  }

  const unknown = problems[0] && {
    reason: problems[0].reason,
    message: problems.map((problem) => problem.message).join("; "),
  };
  status.conditions = [
    needsAttention(old.conditions, [unknown, watchesNothing(me.spec), refusedVerb(me)], now),
  ];
  const plan: J = { status, notBefore: nextPass(me, status, now) };
  if (creates.planned.length) plan.creates = creates.planned;
  if (creates.deferred) {
    plan.notBefore = now + SOON_MS;
    if (observations.alerts) status.polledAt.alerts = 0;
    if (observations.versions) status.polledAt.versions = 0;
  }
  return plan;
}

function watchesNothing(spec: J): Trouble | null {
  if (spec.sweep || spec.alerts || spec.platform) return null;
  return {
    reason: "InvalidSpec",
    message: "no sweep, alerts or platform is set, so nothing is watched",
  };
}

class Creates {
  planned: J[] = [];
  deferred = false;
  private existing: Map<string, J>;

  constructor(items: J[]) {
    this.existing = new Map(items.map((item) => [item.metadata?.name, item]));
  }

  exists(name: string): boolean {
    return this.existing.has(name);
  }

  running(name: string): boolean {
    const item = this.existing.get(name);
    return !!item && !isDeleting(item) && !TERMINAL.includes(item.status?.phase);
  }

  plan(item: J): boolean {
    if (this.planned.length >= MAX_CREATES) {
      this.deferred = true;
      return false;
    }
    this.planned.push(item);
    return true;
  }
}

function sweep(me: J, status: J, creates: Creates, now: number) {
  const sweeps = { started: 0, ...status.sweeps };
  status.sweeps = sweeps;
  const last = sweepItem(me, sweeps.started);
  const lastUnseen = sweeps.started > (sweeps.seen ?? 0);
  if (lastUnseen && creates.exists(last.metadata.name)) sweeps.seen = sweeps.started;
  else if (lastUnseen) creates.plan(last);
  if (now < (status.nextSweepAt ?? now)) return;
  status.nextSweepAt = now + me.spec.sweep.everyMs;
  const lastRunning =
    sweeps.started > 0 && (sweeps.seen !== sweeps.started || creates.running(last.metadata.name));
  if (lastRunning) {
    sweeps.skipped = (sweeps.skipped ?? 0) + 1;
    return;
  }
  if (creates.plan(sweepItem(me, sweeps.started + 1))) sweeps.started += 1;
}

function sweepItem(me: J, n: number): J {
  return newItem(me, `sweep-${slug(me.metadata.name)}-${n}`, "health-sweep", {
    title: `Health sweep ${n} of ${me.metadata.name}`,
    text: scopesText(me.spec.scopes),
  });
}

function firingAlerts(me: J, known: J, alerts: Alert[], creates: Creates, now: number): J {
  const firing: J = {};
  for (const alert of alerts) {
    if (firing[alert.key]) continue;
    const claim = known[alert.key];
    if (claim) {
      firing[alert.key] = claim;
      if (claim.seen) continue;
      if (creates.exists(claim.item)) claim.seen = true;
      else creates.plan(newItem(me, claim.item, "alert", alertInput(alert)));
      continue;
    }
    const item = `alert-${slug(me.metadata.name, 20)}-${shortHash(alert.key)}-${now.toString(36)}`;
    if (creates.plan(newItem(me, item, "alert", alertInput(alert)))) {
      firing[alert.key] = { item, since: now };
    }
  }
  return firing;
}

function newVersions(me: J, status: J, observed: Version[], creates: Creates) {
  for (const version of observed) {
    const id = `${version.service}/${version.environment}`;
    const before = status.versions[id];
    if (before === version.version) continue;
    if (!before) {
      status.versions[id] = version.version;
      continue;
    }
    const item = `release-${slug(me.metadata.name, 20)}-${shortHash(`${id}@${version.version}`)}`;
    const release = { ...version, before };
    if (creates.plan(newItem(me, item, "release", releaseInput(release, before)))) {
      status.versions[id] = version.version;
      status.releases[item] = release;
    }
  }
}

function pendingReleases(me: J, releases: J, creates: Creates): J {
  const pending: J = {};
  for (const [item, release] of Object.entries<J>(releases)) {
    if (creates.exists(item)) continue;
    pending[item] = release;
    creates.plan(newItem(me, item, "release", releaseInput(release, release.before)));
  }
  return pending;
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
