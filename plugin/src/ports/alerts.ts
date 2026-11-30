import type { Observation } from "../protocol.ts";
import type { AdapterRef, Env } from "./outcome.ts";

export type Alert = { key: string; title: string; severity: string; text: string };

export type AlertSource = {
  listAlerts(ref: AdapterRef, env: Env): Promise<Observation<{ alerts: Alert[] }>>;
};
