import { alertSources, forgeListings, platforms, trackers } from "./adapters/index.ts";
import { readPlaybook } from "./playbook-file.ts";
import type { Env } from "./ports/outcome.ts";
import type { J, Observation } from "./protocol.ts";

const observers: Record<string, (request: J, env: Env) => Promise<Observation<unknown>>> = {
  async listOpenChanges(request, env) {
    const forge = forgeListings[request.forge?.listing];
    if (!forge) return noForge(request);
    return forge.listOpenChanges(request.forge, String(request.project), env);
  },
  async whoami(request, env) {
    const forge = forgeListings[request.forge?.listing];
    if (!forge) return noForge(request);
    return forge.whoami(request.forge, env);
  },
  async readHeadDate(request, env) {
    const forge = forgeListings[request.forge?.listing];
    if (!forge) return noForge(request);
    return forge.readHeadDate(request.forge, String(request.project), String(request.head), env);
  },
  async readPlaybook(request, env) {
    return readPlaybook(String(request.name), env);
  },
  async listTickets(request, env) {
    const tracker = trackers[request.tracker?.adapter];
    if (!tracker) return noAdapter("tracker", request.tracker);
    return tracker.listTickets(request.tracker, request.labels ?? [], env);
  },
  async readComments(request, env) {
    const tracker = trackers[request.tracker?.adapter];
    if (!tracker) return noAdapter("tracker", request.tracker);
    return tracker.readComments(request.tracker, String(request.ticket), env);
  },
  async whereRuns(request, env) {
    const platform = platforms[request.platform?.adapter];
    if (!platform) return noAdapter("platform", request.platform);
    return platform.whereRuns(request.platform, request.change, env);
  },
  async listVersions(request, env) {
    const platform = platforms[request.platform?.adapter];
    if (!platform) return noAdapter("platform", request.platform);
    return platform.listVersions(request.platform, request.scopes ?? [], env);
  },
  async listAlerts(request, env) {
    const alerts = alertSources[request.alerts?.adapter];
    if (!alerts) return noAdapter("alerts", request.alerts);
    return alerts.listAlerts(request.alerts, env);
  },
};

function noForge(request: J): Observation<unknown> {
  return { unknown: { why: `no forge listing adapter ${request.forge?.listing}` } };
}

function noAdapter(port: string, ref: J): Observation<unknown> {
  return { unknown: { why: `no ${port} adapter ${ref?.adapter}` } };
}

export async function observe(request: J, env: Env): Promise<Observation<unknown>> {
  const observer = observers[request?.op];
  if (!observer) return { unknown: { why: `unknown probe ${String(request?.op)}` } };
  return observer(request, env);
}
