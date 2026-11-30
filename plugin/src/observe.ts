import { forgeListings } from "./adapters/index.ts";
import type { Env } from "./ports/forge-listing.ts";
import type { J, Observation } from "./protocol.ts";

export async function observe(request: J, env: Env): Promise<Observation<unknown>> {
  if (request?.op !== "listOpenChanges") {
    return { unknown: { why: `unknown probe ${String(request?.op)}` } };
  }
  const list = forgeListings[request.forge?.listing];
  if (!list) return { unknown: { why: `no forge listing adapter ${request.forge?.listing}` } };
  return list(request.forge, String(request.project), env);
}
