import { pagings, trackers } from "./adapters/index.ts";
import type { Env, Outcome } from "./ports/outcome.ts";
import type { J } from "./protocol.ts";

const performers: Record<string, (request: J, env: Env) => Promise<Outcome>> = {
  async comment(request, env) {
    const tracker = trackers[request.tracker?.adapter];
    if (!tracker) return noAdapter("tracker", request.tracker);
    return tracker.comment(
      request.tracker,
      request.ticket,
      request.body,
      request.marker ?? null,
      env,
    );
  },
  async file(request, env) {
    const tracker = trackers[request.tracker?.adapter];
    if (!tracker) return noAdapter("tracker", request.tracker);
    return tracker.file(request.tracker, request.ticket, env);
  },
  async page(request, env) {
    const paging = pagings[request.paging?.adapter];
    if (!paging) return noAdapter("paging", request.paging);
    return paging.page(request.paging, request.page, env);
  },
};

function noAdapter(port: string, ref: J): Outcome {
  return { failed: { why: `no ${port} adapter ${ref?.adapter}` } };
}

export async function perform(request: J, env: Env): Promise<Outcome> {
  const performer = performers[request?.op];
  if (!performer) return { failed: { why: `unknown effect ${String(request?.op)}` } };
  try {
    return await performer(request, env);
  } catch (e) {
    return { unknown: { why: (e as Error).message } };
  }
}
