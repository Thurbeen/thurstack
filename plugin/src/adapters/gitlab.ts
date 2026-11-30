import { workerMark, type ListOpenChanges, type OpenChange } from "../ports/forge-listing.ts";
import type { J } from "../protocol.ts";
import { bearer, getPages } from "./http.ts";

export const gitlab: ListOpenChanges = async (forge, project, env) => {
  const api = forge.apiUrl ?? `https://${forge.host}/api/v4`;
  const auth = bearer(forge, api, env);
  if ("unknown" in auth) return auth;
  const first = `${api}/projects/${encodeURIComponent(project)}/merge_requests?state=opened&per_page=100`;
  const pages = await getPages(first, auth.known, (response) => {
    const next = response.headers.get("x-next-page");
    return next ? `${first}&page=${encodeURIComponent(next)}` : null;
  });
  if ("unknown" in pages) return pages;
  return { known: { changes: pages.known.map(toChange) } };
};

function toChange(mergeRequest: J): OpenChange {
  return {
    number: Number(mergeRequest.iid),
    url: String(mergeRequest.web_url),
    head: String(mergeRequest.sha ?? ""),
    base: String(mergeRequest.target_branch ?? ""),
    draft: mergeRequest.draft === true || mergeRequest.work_in_progress === true,
    author: String(mergeRequest.author?.username ?? ""),
    bot: mergeRequest.author?.bot === true,
    labels: (mergeRequest.labels ?? []).map(String),
    requestedReviewers: (mergeRequest.reviewers ?? []).map((user: J) => String(user.username)),
    workerMark: workerMark(mergeRequest.description),
  };
}
