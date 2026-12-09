import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exporterFromEnv } from "../src/exporter.ts";

type Call = { method: string; path: string; auth?: string; body: any };

const calls: Call[] = [];
const datasets = new Set<string>();
let server: Server;
let host: string;

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const raw = Buffer.concat(chunks);
      const gzipped = request.headers["content-encoding"] === "gzip";
      resolve((gzipped ? gunzipSync(raw) : raw).toString("utf8"));
    });
  });
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const text = await readBody(request);
    const path = request.url ?? "";
    const body =
      text && request.headers["content-type"]?.includes("json") ? JSON.parse(text) : text;
    calls.push({ method: request.method!, path, auth: request.headers.authorization, body });
    const send = (status: number, payload: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(payload));
    };
    const dataset = (name: string) => ({
      id: `ds-${name}`,
      name,
      description: null,
      metadata: null,
      inputSchema: null,
      expectedOutputSchema: null,
      projectId: "p1",
      createdAt: "2026-12-09T00:00:00Z",
      updatedAt: "2026-12-09T00:00:00Z",
    });
    if (request.method === "GET" && path.startsWith("/api/public/v2/datasets/")) {
      const name = decodeURIComponent(path.split("/").pop()!);
      return datasets.has(name) ? send(200, dataset(name)) : send(404, { message: "not found" });
    }
    if (request.method === "POST" && path === "/api/public/v2/datasets") {
      datasets.add(body.name);
      return send(200, dataset(body.name));
    }
    if (request.method === "POST" && path === "/api/public/dataset-items") {
      return send(200, {
        ...body,
        status: "ACTIVE",
        sourceTraceId: null,
        sourceObservationId: null,
        datasetId: `ds-${body.datasetName}`,
        createdAt: "2026-12-09T00:00:00Z",
        updatedAt: "2026-12-09T00:00:00Z",
      });
    }
    if (request.method === "GET" && path.startsWith("/api/public/projects")) {
      return send(200, {
        data: [{ id: "p1", name: "evals", organization: { id: "o", name: "o" }, metadata: {} }],
      });
    }
    if (request.method === "POST" && path === "/api/public/scores") {
      return send(202, { message: "Accepted" });
    }
    if (request.method === "POST" && path === "/api/public/otel/v1/traces") return send(200, {});
    send(404, { message: `no stub for ${request.method} ${path}` });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const env = () => ({
  THURSTACK_EVAL_EXPORTER: "langfuse",
  LANGFUSE_HOST: host,
  LANGFUSE_PUBLIC_KEY: "pk-test",
  LANGFUSE_SECRET_KEY: "sk-test",
});

function spanAttributes(): Record<string, string>[] {
  return calls
    .filter((call) => call.path === "/api/public/otel/v1/traces")
    .flatMap((call) => call.body.resourceSpans ?? [])
    .flatMap((resource: any) => resource.scopeSpans ?? [])
    .flatMap((scope: any) => scope.spans ?? [])
    .map((span: any) =>
      Object.fromEntries(
        (span.attributes ?? []).map((a: any) => [a.key, a.value?.stringValue ?? a.value?.intValue]),
      ),
    );
}

describe("the langfuse exporter", { timeout: 30_000 }, () => {
  it("fails loudly when a setting is missing", async () => {
    await expect(
      exporterFromEnv({ THURSTACK_EVAL_EXPORTER: "langfuse", LANGFUSE_HOST: host }),
    ).rejects.toThrow(
      "THURSTACK_EVAL_EXPORTER=langfuse needs LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY",
    );
  });

  it("upserts the dataset, then posts each arm as an experiment run with its scores", async () => {
    const exporter = (await exporterFromEnv(env()))!;
    const items = [
      {
        id: "thurstack-unslop-session",
        case: "unslop",
        run: "session",
        input: "Tighten this.",
        expected: ["Shorter"],
      },
      {
        id: "thurstack-pub-push-routing",
        case: "pub-push",
        run: "routing",
        input: "Push it.",
        expected: "skill:publish",
      },
    ];
    await exporter.dataset({ name: "thurstack-evals", items });
    await exporter.dataset({ name: "thurstack-evals", items });

    const url = await exporter.experiment(
      {
        name: "b-codex",
        arm: "b",
        ref: "v2",
        commit: "2222222",
        harness: "codex",
        models: ["m-1"],
        skills: { unslop: "bbbb" },
      },
      [1, 2].map((repeat) => ({
        item: "thurstack-unslop-session",
        task: `s-unslop-session-codex-b-r${repeat}`,
        repeat,
        outcome: "shipped",
        output: "done",
        scores: [
          {
            name: "Shorter",
            value: repeat === 1 ? 1 : 0,
            kind: "boolean" as const,
            comment: "seen",
          },
          { name: "cost", value: 0.5, kind: "number" as const },
        ],
      })),
    );

    expect(calls.every((call) => call.auth === `Basic ${btoa("pk-test:sk-test")}`)).toBe(true);
    expect(
      calls.filter((c) => c.method === "POST" && c.path === "/api/public/v2/datasets"),
    ).toHaveLength(1);
    const upserts = calls.filter((c) => c.path === "/api/public/dataset-items").map((c) => c.body);
    expect(upserts).toHaveLength(4);
    expect(upserts[0]).toMatchObject({
      datasetName: "thurstack-evals",
      id: "thurstack-unslop-session",
      input: "Tighten this.",
      expectedOutput: ["Shorter"],
      metadata: { case: "unslop", run: "session" },
    });

    const roots = spanAttributes().filter((a) => a["langfuse.experiment.item.id"]);
    expect(roots).toHaveLength(2);
    for (const root of roots) {
      expect(root).toMatchObject({
        "langfuse.experiment.dataset.id": "ds-thurstack-evals",
        "langfuse.experiment.item.id": "thurstack-unslop-session",
      });
      expect(root["langfuse.experiment.name"]).toMatch(/^b-codex - /);
      expect(JSON.parse(root["langfuse.experiment.metadata"]!)).toMatchObject({
        arm: "b",
        ref: "v2",
        commit: "2222222",
        harness: "codex",
        models: ["m-1"],
      });
    }

    const scores = calls.filter((c) => c.path === "/api/public/scores").flatMap((c) => c.body);
    expect(scores.map((s: any) => [s.name, s.value, s.dataType]).sort()).toEqual([
      ["Shorter", 0, "BOOLEAN"],
      ["Shorter", 1, "BOOLEAN"],
      ["cost", 0.5, "NUMERIC"],
      ["cost", 0.5, "NUMERIC"],
    ]);
    expect(scores.every((s: any) => typeof s.traceId === "string")).toBe(true);
    expect(url).toMatch(new RegExp(`^${host}/project/p1/experiments/results\\?baseline=`));
  });

  it("refuses a second exporter that would send to another host", async () => {
    await expect(
      exporterFromEnv({ ...env(), LANGFUSE_HOST: "http://127.0.0.1:9" }).then((e) =>
        e!.experiment(
          { name: "a-codex", arm: "a", ref: "v1", harness: "codex", models: [], skills: {} },
          [],
        ),
      ),
    ).rejects.toThrow("one Langfuse host and key pair per process");
  });

  it("starts a new experiment run on every export, even under the same arm name", async () => {
    const exporter = (await exporterFromEnv(env()))!;
    await exporter.dataset({
      name: "thurstack-evals",
      items: [
        { id: "thurstack-x-routing", case: "x", run: "routing", input: "Go.", expected: "none" },
      ],
    });
    const before = new Set(spanAttributes().map((a) => a["langfuse.experiment.name"]));
    const once = () =>
      exporter.experiment(
        { name: "a-codex", arm: "a", ref: "v1", harness: "codex", models: [], skills: {} },
        [
          {
            item: "thurstack-x-routing",
            task: "r-x-codex",
            repeat: 1,
            outcome: "shipped",
            output: "none",
            scores: [],
          },
        ],
      );
    const urls = [await once(), await once()];
    const runs = new Set(
      spanAttributes()
        .map((a) => a["langfuse.experiment.name"])
        .filter((name) => name && !before.has(name)),
    );
    expect([...runs].every((name) => name!.startsWith("a-codex"))).toBe(true);
    expect(runs.size).toBe(2);
    expect(urls[0]).not.toBe(urls[1]);
  });
});
