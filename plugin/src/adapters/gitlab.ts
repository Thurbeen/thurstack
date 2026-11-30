import {
  workerMark,
  type ForgeListing,
  type ForgeRef,
  type OpenChange,
} from "../ports/forge-listing.ts";
import type { J } from "../protocol.ts";
import { bearer, getOne, getPages } from "./http.ts";

const DELETED_USER = "ghost";

function apiOf(forge: ForgeRef): string {
  return forge.apiUrl ?? `https://${forge.host}/api/v4`;
}

export const gitlab: ForgeListing = {
  async listOpenChanges(forge, project, env) {
    const api = apiOf(forge);
    const auth = bearer(forge, api, env);
    if ("unknown" in auth) return auth;
    const first = `${api}/projects/${encodeURIComponent(project)}/merge_requests?state=opened&per_page=100`;
    const pages = await getPages(first, auth.known, (response) => {
      const next = response.headers.get("x-next-page");
      return next ? `${first}&page=${encodeURIComponent(next)}` : null;
    });
    if ("unknown" in pages) return pages;
    return { known: { changes: pages.known.map(toChange) } };
  },

  async whoami(forge, env) {
    const api = apiOf(forge);
    const auth = bearer(forge, api, env);
    if ("unknown" in auth) return auth;
    const user = await getOne(`${api}/user`, auth.known);
    if ("unknown" in user) return user;
    const login = (user.known as J)?.username;
    return login
      ? { known: { login: String(login) } }
      : { unknown: { why: "Unreadable: no login" } };
  },

  async readHeadDate(forge, project, head, env) {
    const api = apiOf(forge);
    const auth = bearer(forge, api, env);
    if ("unknown" in auth) return auth;
    const commit = await getOne(
      `${api}/projects/${encodeURIComponent(project)}/repository/commits/${encodeURIComponent(head)}`,
      auth.known,
    );
    if ("unknown" in commit) return commit;
    const headAt = Date.parse((commit.known as J)?.committed_date);
    return headAt ? { known: { headAt } } : { unknown: { why: "Unreadable: no commit date" } };
  },
};

function toChange(mergeRequest: J): OpenChange {
  const author = String(mergeRequest.author?.username ?? "");
  return {
    number: Number(mergeRequest.iid),
    url: String(mergeRequest.web_url),
    head: String(mergeRequest.sha ?? ""),
    base: String(mergeRequest.target_branch ?? ""),
    draft: mergeRequest.draft === true || mergeRequest.work_in_progress === true,
    author,
    bot: mergeRequest.author?.bot === true,
    deleted: author === DELETED_USER,
    labels: (mergeRequest.labels ?? []).map(String),
    requestedReviewers: (mergeRequest.reviewers ?? []).map((user: J) => String(user.username)),
    workerMark: workerMark(mergeRequest.description),
  };
}
