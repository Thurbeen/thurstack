import { describe, expect, it } from "vitest";
import { probes, reconcile } from "../src/monitor-source.ts";
import type { J } from "../src/protocol.ts";
import { NOW, request } from "./objects.ts";
import { workItem } from "./work-objects.ts";

function monitor(spec: J = {}, status: J = {}): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "MonitorSource",
    metadata: { name: "prod", uid: "uid-prod", generation: 1 },
    spec: {
      scopes: [{ name: "app", objectives: ["99.9% of requests under 300 ms"] }],
      sweep: { everyMs: 3_600_000 },
      alerts: { adapter: "fake" },
      platform: { adapter: "fake" },
      tasks: { default: { taskConfig: "operate", host: "local/read-only" } },
      ...spec,
    },
    status,
  };
}

const items = (list: J[]) => ({ items: { known: list } });
const alert = (key: string) => ({ key, title: `${key} firing`, severity: "high", text: "5xx up" });

describe("MonitorSource probes", () => {
  it("reads its WorkItems, then the alerts and the versions when each is due", () => {
    expect(probes(request(monitor()))).toEqual([
      {
        id: "items",
        type: "list",
        kind: "WorkItem",
        labels: { "thurstack.dev/monitor-source": "prod" },
      },
    ]);
    expect(probes(request(monitor(), items([])))).toEqual([
      { id: "alerts", type: "plugin", request: { op: "listAlerts", alerts: { adapter: "fake" } } },
      {
        id: "versions",
        type: "plugin",
        request: { op: "listVersions", platform: { adapter: "fake" }, scopes: ["app"] },
      },
    ]);
    const fresh = monitor({}, { polledAt: { alerts: NOW - 1000, versions: NOW - 1000 } });
    expect(probes(request(fresh, items([])))).toEqual([]);
  });
});

describe("MonitorSource sweeps", () => {
  it("starts a sweep at once, then schedules the next one through notBefore", () => {
    const plan = reconcile(request(monitor({ alerts: undefined, platform: undefined }), items([])));
    const [sweep] = plan.creates;
    expect(sweep).toMatchObject({
      kind: "WorkItem",
      metadata: { name: "sweep-prod-1", labels: { "thurstack.dev/monitor-source": "prod" } },
      spec: {
        source: { kind: "MonitorSource", name: "prod" },
        playbook: "health-sweep",
        workspace: [],
        depth: 0,
      },
    });
    expect(sweep.spec.input.text).toContain("99.9% of requests under 300 ms");
    expect(plan.status).toMatchObject({ nextSweepAt: NOW + 3_600_000, sweeps: { started: 1 } });
    expect(plan.notBefore).toBe(NOW + 3_600_000);
  });

  it("skips a sweep while the last one still runs", () => {
    const due = monitor({}, { nextSweepAt: NOW - 1, sweeps: { started: 1 } });
    const running = workItem(
      { source: { kind: "MonitorSource", name: "prod" }, playbook: "health-sweep" },
      { phase: "Running" },
      { name: "sweep-prod-1" },
    );
    const plan = reconcile(request(due, items([running])));
    expect(plan.creates).toBeUndefined();
    expect(plan.status.sweeps).toEqual({ started: 1, skipped: 1 });
    expect(plan.status.nextSweepAt).toBe(NOW + 3_600_000);
  });
});

describe("MonitorSource alerts", () => {
  it("creates one alert WorkItem per firing alert key, once", () => {
    const quiet = monitor({ sweep: undefined, platform: undefined });
    const first = reconcile(
      request(quiet, {
        ...items([]),
        alerts: { known: { alerts: [alert("a1"), alert("a1"), alert("a2")] } },
      }),
    );
    expect(first.creates.map((c: J) => c.spec.playbook)).toEqual(["alert", "alert"]);
    expect(first.creates[0].spec.input).toMatchObject({ title: "a1 firing" });
    expect(Object.keys(first.status.alerts)).toEqual(["a1", "a2"]);

    const again = reconcile(
      request(monitor({ sweep: undefined, platform: undefined }, first.status), {
        ...items([]),
        alerts: { known: { alerts: [alert("a1")] } },
      }),
    );
    expect(again.creates).toBeUndefined();
    expect(Object.keys(again.status.alerts)).toEqual(["a1"]);
  });

  it("keeps its alerts while the alert source is Unknown", () => {
    const old = { alerts: { a1: { item: "alert-x", since: NOW - 5 } } };
    const plan = reconcile(
      request(monitor({ sweep: undefined, platform: undefined }, old), {
        ...items([]),
        alerts: { unknown: { why: "Unavailable" } },
      }),
    );
    expect(plan.status.alerts).toEqual(old.alerts);
    expect(plan.status.conditions).toContainEqual(
      expect.objectContaining({ type: "NeedsAttention", status: "True", reason: "AlertsUnknown" }),
    );
  });
});

describe("MonitorSource versions", () => {
  it("records versions first, then starts a release WorkItem for each new one", () => {
    const quiet = monitor({ sweep: undefined, alerts: undefined });
    const versions = (version: string) => ({
      known: { versions: [{ service: "app", environment: "prod", version }] },
    });
    const first = reconcile(request(quiet, { ...items([]), versions: versions("v1") }));
    expect(first.creates).toBeUndefined();
    expect(first.status.versions).toEqual({ "app/prod": "v1" });

    const next = reconcile(
      request(monitor({ sweep: undefined, alerts: undefined }, first.status), {
        ...items([]),
        versions: versions("v2"),
      }),
    );
    expect(next.creates[0]).toMatchObject({
      kind: "WorkItem",
      spec: { playbook: "release", input: { title: "app v2 in prod" } },
    });
    expect(next.creates[0].spec.input.text).toContain("was v1");
  });
});
