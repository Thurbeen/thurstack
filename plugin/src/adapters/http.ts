import type { Env, ForgeRef } from "../ports/forge-listing.ts";
import type { Observation, Unknown } from "../protocol.ts";

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_PAGES = 10;

export type Headers = Record<string, string>;

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

export function bearer(forge: ForgeRef, api: string, env: Env): Observation<Headers> {
  if (!forge.tokenEnv) return { known: {} };
  const token = env[forge.tokenEnv];
  if (!token) return { unknown: { why: `NotLoggedIn: ${forge.tokenEnv} is not set` } };
  const to = URL.parse(api);
  if (!to) return { unknown: { why: `Refused: ${api} is not a URL` } };
  if (to.protocol !== "https:" && !LOOPBACK.includes(to.hostname)) {
    return {
      unknown: { why: `Refused: ${forge.tokenEnv} is sent only over https, not to ${to.host}` },
    };
  }
  return { known: { authorization: `Bearer ${token}` } };
}

export async function getOne(url: string, headers: Headers): Promise<Observation<unknown>> {
  const answer = await get(url, headers);
  return "unknown" in answer ? answer : { known: answer.known.body };
}

export async function getPages(
  first: string,
  headers: Headers,
  nextPage: (response: Response, current: string) => string | null,
): Promise<Observation<unknown[]>> {
  const items: unknown[] = [];
  let url: string | null = first;
  for (let page = 0; url; page++) {
    if (page === MAX_PAGES) return { unknown: { why: `TooMany: more than ${MAX_PAGES} pages` } };
    const answer = await get(url, headers);
    if ("unknown" in answer) return answer;
    const { response, body } = answer.known;
    if (!Array.isArray(body)) return { unknown: { why: "Unreadable: not a list" } };
    items.push(...body);
    url = nextPage(response, url);
    if (url && headers.authorization && URL.parse(url)?.origin !== new URL(first).origin) {
      return { unknown: { why: "Refused: the next page is on another origin" } };
    }
  }
  return { known: items };
}

async function get(
  url: string,
  headers: Headers,
): Promise<Observation<{ response: Response; body: unknown }>> {
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (e) {
    return { unknown: { why: `Unavailable: ${(e as Error).message}` } };
  }
  const refused = refusal(response);
  if (refused) return { unknown: refused };
  const body: unknown = await response.json().catch(() => null);
  return { known: { response, body } };
}

function refusal(response: Response): Unknown | null {
  if (response.ok) return null;
  const retryAfterSeconds = Number(response.headers.get("retry-after"));
  const rateLimited =
    response.status === 429 ||
    (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
  if (rateLimited) {
    return {
      why: "Throttled",
      ...(retryAfterSeconds > 0 ? { retryAfterMs: retryAfterSeconds * 1000 } : {}),
    };
  }
  if (response.status === 401) return { why: "NotLoggedIn" };
  if (response.status === 403 || response.status === 404) return { why: "Refused" };
  return { why: `Unavailable: HTTP ${response.status}` };
}
