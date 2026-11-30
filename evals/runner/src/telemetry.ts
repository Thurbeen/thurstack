export type Usage = { cost?: number; turns?: number };

type Attribute = { key: string; value?: { stringValue?: string } };
type Resource = { attributes?: Attribute[] };
type DataPoint = { asDouble?: number; asInt?: string | number };
type Metric = { name?: string; sum?: { dataPoints?: DataPoint[] } };
type LogRecord = { attributes?: Attribute[]; body?: { stringValue?: string } };
type Line = {
  resourceMetrics?: { resource?: Resource; scopeMetrics?: { metrics?: Metric[] }[] }[];
  resourceLogs?: { resource?: Resource; scopeLogs?: { logRecords?: LogRecord[] }[] }[];
};

export function readUsage(otlpJsonLines: string): Map<string, Usage> {
  const usage = new Map<string, Usage>();
  const add = (task: string | undefined, key: keyof Usage, amount: number) => {
    if (!task) return;
    const entry = usage.get(task) ?? {};
    entry[key] = (entry[key] ?? 0) + amount;
    usage.set(task, entry);
  };
  for (const text of otlpJsonLines.split("\n")) {
    if (!text.trim()) continue;
    const line = JSON.parse(text) as Line;
    for (const { resource, scopeMetrics = [] } of line.resourceMetrics ?? []) {
      for (const metric of scopeMetrics.flatMap((scope) => scope.metrics ?? [])) {
        if (!metric.name?.endsWith("cost.usage")) continue;
        for (const point of metric.sum?.dataPoints ?? []) {
          add(fleetTask(resource), "cost", Number(point.asDouble ?? point.asInt ?? 0));
        }
      }
    }
    for (const { resource, scopeLogs = [] } of line.resourceLogs ?? []) {
      for (const record of scopeLogs.flatMap((scope) => scope.logRecords ?? [])) {
        const event = attribute(record.attributes, "event.name") ?? record.body?.stringValue ?? "";
        if (event.endsWith("api_request")) add(fleetTask(resource), "turns", 1);
      }
    }
  }
  return usage;
}

function fleetTask(resource: Resource | undefined): string | undefined {
  return attribute(resource?.attributes, "fleet.task");
}

function attribute(attributes: Attribute[] | undefined, key: string): string | undefined {
  return attributes?.find((a) => a.key === key)?.value?.stringValue;
}
