import { LangfuseClient } from "@langfuse/client";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import type { Dataset, Experiment, Exporter, RunRecord } from "../exporter.ts";

export type LangfuseSettings = { host: string; publicKey: string; secretKey: string };

type StoredItem = Awaited<ReturnType<LangfuseClient["api"]["datasetItems"]["create"]>>;

export function langfuseExporter(settings: LangfuseSettings): Exporter {
  const credentials = {
    baseUrl: settings.host,
    publicKey: settings.publicKey,
    secretKey: settings.secretKey,
  };
  const client = new LangfuseClient(credentials);
  const provider = new NodeTracerProvider({
    spanProcessors: [new LangfuseSpanProcessor({ ...credentials, exportMode: "immediate" })],
  });
  provider.register();
  const items = new Map<string, StoredItem>();

  return {
    async dataset(dataset: Dataset) {
      await upsertDataset(client, dataset.name);
      for (const item of dataset.items) {
        items.set(
          item.id,
          await client.api.datasetItems.create({
            datasetName: dataset.name,
            id: item.id,
            input: item.input,
            expectedOutput: item.expected,
            metadata: { case: item.case, run: item.run },
          }),
        );
      }
    },

    async experiment(experiment: Experiment, records: RunRecord[]) {
      const byTask = new Map(records.map((record) => [record.task, record]));
      const result = await client.experiment.run({
        name: experiment.name,
        runName: experiment.name,
        description: `thurstack skills at ${experiment.ref} on ${experiment.harness}`,
        metadata: {
          arm: experiment.arm,
          ref: experiment.ref,
          ...(experiment.commit ? { commit: experiment.commit } : {}),
          harness: experiment.harness,
          models: experiment.models,
          skills: experiment.skills,
        },
        maxConcurrency: 1,
        data: records.map((record) => {
          const item = items.get(record.item);
          if (!item)
            throw new Error(`${record.task}: dataset item ${record.item} was not exported`);
          return { ...item, metadata: { ...(item.metadata as object), task: record.task } };
        }),
        task: async (item) => {
          const record = byTask.get((item.metadata as { task: string }).task)!;
          return {
            task: record.task,
            repeat: record.repeat,
            outcome: record.outcome,
            output: record.output,
          };
        },
        evaluators: [
          async ({ output }) =>
            byTask.get((output as { task: string }).task)!.scores.map((score) => ({
              name: score.name,
              value: score.value,
              dataType: score.kind === "boolean" ? ("BOOLEAN" as const) : ("NUMERIC" as const),
              ...(score.comment ? { comment: score.comment } : {}),
            })),
        ],
      });
      await provider.forceFlush();
      await client.flush();
      return result.experimentUrl ?? (await client.getExperimentUrl(result.experimentId));
    },
  };
}

async function upsertDataset(client: LangfuseClient, name: string): Promise<void> {
  try {
    await client.api.datasets.get(name);
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;
    await client.api.datasets.create({ name });
  }
}
