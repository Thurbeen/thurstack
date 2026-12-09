import { appendFileSync } from "node:fs";
import type { Exporter } from "../src/exporter.ts";

export default function stubExporter(env: Record<string, string | undefined>): Exporter {
  const log = env.STUB_EXPORTER_LOG;
  if (!log) throw new Error("the stub exporter needs STUB_EXPORTER_LOG");
  const record = (call: string, ...args: unknown[]) =>
    appendFileSync(log, `${JSON.stringify({ call, args })}\n`);
  return {
    async dataset(dataset) {
      record("dataset", dataset);
    },
    async experiment(experiment, records) {
      record("experiment", experiment, records);
      return `stub://${experiment.name}`;
    },
  };
}
