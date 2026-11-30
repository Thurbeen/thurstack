import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { manifest } from "./manifest.ts";
import * as monitorSource from "./monitor-source.ts";
import { observe } from "./observe.ts";
import { perform } from "./perform.ts";
import type { J } from "./protocol.ts";
import * as review from "./review.ts";
import * as reviewSource from "./review-source.ts";
import * as workItem from "./work-item.ts";
import * as workSource from "./work-source.ts";

const controllers: Record<string, { probes: (req: J) => J[]; reconcile: (req: J) => J }> = {
  ReviewSource: reviewSource,
  Review: review,
  WorkSource: workSource,
  WorkItem: workItem,
  MonitorSource: monitorSource,
};

function controllerFor(kind: string) {
  const controller = controllers[kind];
  if (!controller) throw new Error(`unknown kind ${kind}`);
  return controller;
}

export async function answer(call: string, req: J): Promise<J> {
  const id = req?.id ?? null;
  try {
    switch (call) {
      case "manifest":
        return { id, ok: true, manifest: manifest() };
      case "probes":
        return { id, ok: true, probes: controllerFor(req.object?.kind).probes(req) };
      case "reconcile":
        return { id, ok: true, plan: controllerFor(req.object?.kind).reconcile(req) };
      case "observe":
        return { id, ok: true, ...(await observe(req.probe?.request, process.env)) };
      case "perform":
        return { id, ok: true, outcome: await perform(req.effect?.request, process.env) };
      default:
        return { id, ok: false, why: `unknown call ${call}` };
    }
  } catch (e) {
    return { id, ok: false, why: (e as Error).message ?? String(e) };
  }
}

async function serveOneCall() {
  const call = process.argv.at(-1) ?? "";
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const answers: string[] = [];
  for (const line of input.split("\n").filter((l) => l.trim())) {
    let req: J;
    try {
      req = JSON.parse(line);
    } catch (e) {
      answers.push(JSON.stringify({ id: null, ok: false, why: `unreadable request: ${e}` }));
      continue;
    }
    answers.push(JSON.stringify(await answer(call, req)));
  }
  process.stdout.write(answers.map((line) => `${line}\n`).join(""));
}

const runAsProgram =
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (runAsProgram) await serveOneCall();
