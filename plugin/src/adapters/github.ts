import { workerMark, type ListOpenChanges, type OpenChange } from "../ports/forge-listing.ts";
import type { J } from "../protocol.ts";
import { bearer, getPages } from "./http.ts";

const NEXT_LINK = /<([^>]+)>;\s*rel="next"/;

export const github: ListOpenChanges = async (forge, project, env) => {
  const api =
    forge.apiUrl ??
    (forge.host === "github.com" ? "https://api.github.com" : `https://${forge.host}/api/v3`);
  const auth = bearer(forge, api, env);
  if ("unknown" in auth) return auth;
  const pages = await getPages(
    `${api}/repos/${project}/pulls?state=open&per_page=100`,
    { accept: "application/vnd.github+json", ...auth.known },
    (response) => NEXT_LINK.exec(response.headers.get("link") ?? "")?.[1] ?? null,
  );
  if ("unknown" in pages) return pages;
  return { known: { changes: pages.known.map(toChange) } };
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
    labels: (pull.labels ?? []).map((label: J) => String(label.name)),
    requestedReviewers: (pull.requested_reviewers ?? []).map((user: J) => String(user.login)),
    workerMark: workerMark(pull.body),
  };
}
