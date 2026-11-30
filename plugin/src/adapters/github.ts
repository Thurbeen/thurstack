import {
  workerMark,
  type ForgeListing,
  type ForgeRef,
  type OpenChange,
} from "../ports/forge-listing.ts";
import type { J } from "../protocol.ts";
import { bearer, getOne, getPages } from "./http.ts";

const NEXT_LINK = /<([^>]+)>;\s*rel="next"/;
const DELETED_USER = "ghost";
const ACCEPT = { accept: "application/vnd.github+json" };

function apiOf(forge: ForgeRef): string {
  return (
    forge.apiUrl ??
    (forge.host === "github.com" ? "https://api.github.com" : `https://${forge.host}/api/v3`)
  );
}

export const github: ForgeListing = {
  async listOpenChanges(forge, project, env) {
    const api = apiOf(forge);
    const auth = bearer(forge, api, env);
    if ("unknown" in auth) return auth;
    const pages = await getPages(
      `${api}/repos/${project}/pulls?state=open&per_page=100`,
      { ...ACCEPT, ...auth.known },
      (response) => NEXT_LINK.exec(response.headers.get("link") ?? "")?.[1] ?? null,
    );
    if ("unknown" in pages) return pages;
    return { known: { changes: pages.known.map(toChange) } };
  },

  async whoami(forge, env) {
    const api = apiOf(forge);
    const auth = bearer(forge, api, env);
    if ("unknown" in auth) return auth;
    const user = await getOne(`${api}/user`, { ...ACCEPT, ...auth.known });
    if ("unknown" in user) return user;
    const login = (user.known as J)?.login;
    return login
      ? { known: { login: String(login) } }
      : { unknown: { why: "Unreadable: no login" } };
  },

  async readHeadDate(forge, project, head, env) {
    const api = apiOf(forge);
    const auth = bearer(forge, api, env);
    if ("unknown" in auth) return auth;
    const commit = await getOne(`${api}/repos/${project}/commits/${encodeURIComponent(head)}`, {
      ...ACCEPT,
      ...auth.known,
    });
    if ("unknown" in commit) return commit;
    const headAt = Date.parse((commit.known as J)?.commit?.committer?.date);
    return headAt ? { known: { headAt } } : { unknown: { why: "Unreadable: no commit date" } };
  },
};

function toChange(pull: J): OpenChange {
  return {
    number: Number(pull.number),
    url: String(pull.html_url),
    head: String(pull.head?.sha ?? ""),
    base: String(pull.base?.ref ?? ""),
    draft: pull.draft === true,
    author: String(pull.user?.login ?? ""),
    bot: pull.user?.type === "Bot",
    deleted: pull.user == null || pull.user.login === DELETED_USER,
    labels: (pull.labels ?? []).map((label: J) => String(label.name)),
    requestedReviewers: (pull.requested_reviewers ?? []).map((user: J) => String(user.login)),
    workerMark: workerMark(pull.body),
  };
}
