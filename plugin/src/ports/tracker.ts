import type { Observation } from "../protocol.ts";
import type { AdapterRef, Env, Outcome } from "./outcome.ts";

export type TrackerRef = AdapterRef & { project: string };

export type Ticket = {
  key: string;
  url: string;
  title: string;
  body: string;
  type: string | null;
  labels: string[];
};

export type TicketComment = { id: string; author: string; body: string; at: number; mine: boolean };

export type NewTicket = { title: string; body: string; labels: string[] };

export type Tracker = {
  listTickets(
    ref: TrackerRef,
    labels: string[],
    env: Env,
  ): Promise<Observation<{ tickets: Ticket[] }>>;
  readComments(
    ref: TrackerRef,
    key: string,
    env: Env,
  ): Promise<Observation<{ comments: TicketComment[] }>>;
  comment(
    ref: TrackerRef,
    key: string,
    body: string,
    marker: string | null,
    env: Env,
  ): Promise<Outcome>;
  file(ref: TrackerRef, ticket: NewTicket, env: Env): Promise<Outcome>;
};

const MARK = /<!--\s*thurstack:(\S+)\s*-->/;

export function mark(id: string): string {
  return `<!-- thurstack:${id} -->`;
}

export function markOf(body: string): string | null {
  return MARK.exec(body)?.[1] ?? null;
}
