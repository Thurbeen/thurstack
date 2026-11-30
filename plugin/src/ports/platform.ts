import type { Observation } from "../protocol.ts";
import type { AdapterRef, Env } from "./outcome.ts";

export type Deployment = { environment: string; version: string };

export type Version = { service: string; environment: string; version: string; notes?: string };

export type ChangeRef = { url: string; head: string | null };

export type Platform = {
  whereRuns(
    ref: AdapterRef,
    change: ChangeRef,
    env: Env,
  ): Promise<Observation<{ deployments: Deployment[] }>>;
  listVersions(
    ref: AdapterRef,
    scopes: string[],
    env: Env,
  ): Promise<Observation<{ versions: Version[] }>>;
};
