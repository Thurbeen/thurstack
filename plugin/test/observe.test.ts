import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { observe } from "../src/observe.ts";
import { workerMark } from "../src/ports/forge-listing.ts";
import { change } from "./objects.ts";

type Route = (req: IncomingMessage, res: ServerResponse, base: string) => void;

const servers: { close: () => void }[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

async function serve(route: Route): Promise<string> {
  let base = "";
  const server = createServer((req, res) => route(req, res, base));
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return base;
}

function json(res: ServerResponse, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(200, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

const list = (listing: string, apiUrl?: string) => ({
  op: "listOpenChanges",
  forge: { listing, host: "forge.test", tokenEnv: "FORGE_TOKEN", ...(apiUrl ? { apiUrl } : {}) },
  project: "acme/app",
});

describe("the worker mark", () => {
  it("is the Task uid in the last marker of a description", () => {
    expect(workerMark("Fixes it.\n\n<!-- fleet:worker u1-abc -->\n")).toBe("u1-abc");
    expect(workerMark("A person wrote this.")).toBeNull();
    expect(workerMark(null)).toBeNull();
  });
});

describe("the fake forge listing", () => {
  it("reads the open changes of a project from its directory", async () => {
    const dir = mkdtempSync(join(tmpdir(), "thurstack-fake-forge-"));
    writeFileSync(join(dir, "changes.json"), JSON.stringify({ "acme/app": [change(1)] }));
    expect(await observe(list("fake"), { THURSTACK_FAKE_FORGE_DIR: dir })).toEqual({
      known: { changes: [change(1)] },
    });
  });

  it("is Unknown without its directory", async () => {
    expect(await observe(list("fake"), {})).toEqual({
      unknown: { why: "THURSTACK_FAKE_FORGE_DIR is not set" },
    });
  });
});

describe("the GitHub listing", () => {
  it("maps every page of open pull requests", async () => {
    const pull = (number: number, extra: object = {}) => ({
      number,
      html_url: `https://forge.test/acme/app/pull/${number}`,
      head: { sha: "a".repeat(40) },
      base: { ref: "main" },
      draft: false,
      user: { login: "alice", type: "User" },
      labels: [{ name: "ready" }],
      requested_reviewers: [{ login: "bob" }],
      body: null,
      ...extra,
    });
    let auth = "";
    const base = await serve((req, res, root) => {
      auth = String(req.headers.authorization);
      if (req.url === "/repos/acme/app/pulls?state=open&per_page=100") {
        json(res, [pull(1)], { link: `<${root}/page2>; rel="next"` });
      } else {
        json(res, [
          pull(2, {
            draft: true,
            user: { login: "bot[bot]", type: "Bot" },
            body: "x\n<!-- fleet:worker u1 -->",
          }),
          pull(3, { user: null }),
          pull(4, { user: { login: "ghost", type: "User" } }),
        ]);
      }
    });
    const got = await observe(list("github", base), { FORGE_TOKEN: "t0ken" });
    expect(auth).toBe("Bearer t0ken");
    expect(got).toEqual({
      known: {
        changes: [
          change(1, { head: "a".repeat(40), labels: ["ready"], requestedReviewers: ["bob"] }),
          change(2, {
            head: "a".repeat(40),
            labels: ["ready"],
            requestedReviewers: ["bob"],
            draft: true,
            author: "bot[bot]",
            bot: true,
            workerMark: "u1",
          }),
          change(3, {
            head: "a".repeat(40),
            labels: ["ready"],
            requestedReviewers: ["bob"],
            author: "",
            deleted: true,
          }),
          change(4, {
            head: "a".repeat(40),
            labels: ["ready"],
            requestedReviewers: ["bob"],
            author: "ghost",
            deleted: true,
          }),
        ],
      },
    });
  });

  it("is Unknown and Throttled when the forge limits the rate", async () => {
    const base = await serve((_req, res) => {
      res.writeHead(429, { "retry-after": "30" });
      res.end();
    });
    expect(await observe(list("github", base), { FORGE_TOKEN: "t" })).toEqual({
      unknown: { why: "Throttled", retryAfterMs: 30_000 },
    });
  });

  it("is Unknown without its token", async () => {
    expect(await observe(list("github", "http://127.0.0.1:9"), {})).toEqual({
      unknown: { why: "NotLoggedIn: FORGE_TOKEN is not set" },
    });
  });
});

describe("a token on its way to the forge", () => {
  it("is not sent in clear text to a host that is not this machine", async () => {
    for (const listing of ["github", "gitlab"]) {
      expect(await observe(list(listing, "http://forge.test/api"), { FORGE_TOKEN: "t" })).toEqual({
        unknown: { why: "Refused: FORGE_TOKEN is sent only over https, not to forge.test" },
      });
    }
  });

  it("does not follow a next page to another origin", async () => {
    let leaked = "";
    const elsewhere = await serve((req, res) => {
      leaked = String(req.headers.authorization);
      json(res, []);
    });
    const base = await serve((_req, res) => {
      json(res, [], { link: `<${elsewhere}/page2>; rel="next"` });
    });
    expect(await observe(list("github", base), { FORGE_TOKEN: "t" })).toEqual({
      unknown: { why: "Refused: the next page is on another origin" },
    });
    expect(leaked).toBe("");
  });

  it("lists without a token as before, to another origin too, since nothing secret leaves", async () => {
    const elsewhere = await serve((_req, res) => json(res, []));
    const base = await serve((_req, res) => {
      json(res, [], { link: `<${elsewhere}/page2>; rel="next"` });
    });
    const anonymous = { op: "listOpenChanges", project: "acme/app" };
    const forge = { listing: "github", host: "forge.test", apiUrl: base };
    expect(await observe({ ...anonymous, forge }, {})).toEqual({ known: { changes: [] } });
  });
});

describe("the forge account and head dates", () => {
  const forgeOf = (listing: string, apiUrl: string) => ({
    listing,
    host: "forge.test",
    tokenEnv: "FORGE_TOKEN",
    apiUrl,
  });
  const at = "2026-11-02T10:00:00Z";

  it("reads the login a GitHub token acts as, and a head's commit date", async () => {
    const paths: string[] = [];
    const base = await serve((req, res) => {
      paths.push(String(req.url));
      if (req.url === "/user") json(res, { login: "reviewer" });
      else json(res, { commit: { committer: { date: at } } });
    });
    const forge = forgeOf("github", base);
    const env = { FORGE_TOKEN: "t" };
    expect(await observe({ op: "whoami", forge }, env)).toEqual({ known: { login: "reviewer" } });
    expect(
      await observe({ op: "readHeadDate", forge, project: "acme/app", head: "abc" }, env),
    ).toEqual({ known: { headAt: Date.parse(at) } });
    expect(paths).toEqual(["/user", "/repos/acme/app/commits/abc"]);
  });

  it("reads the login a GitLab token acts as, and a head's commit date", async () => {
    const paths: string[] = [];
    const base = await serve((req, res) => {
      paths.push(String(req.url));
      if (req.url === "/user") json(res, { username: "reviewer" });
      else json(res, { committed_date: at });
    });
    const forge = forgeOf("gitlab", base);
    const env = { FORGE_TOKEN: "t" };
    expect(await observe({ op: "whoami", forge }, env)).toEqual({ known: { login: "reviewer" } });
    expect(
      await observe({ op: "readHeadDate", forge, project: "acme/app", head: "abc" }, env),
    ).toEqual({ known: { headAt: Date.parse(at) } });
    expect(paths).toEqual(["/user", "/projects/acme%2Fapp/repository/commits/abc"]);
  });

  it("is Unknown when the forge refuses the login, as GitHub does to an App's token", async () => {
    const base = await serve((_req, res) => {
      res.writeHead(403);
      res.end();
    });
    expect(
      await observe({ op: "whoami", forge: forgeOf("github", base) }, { FORGE_TOKEN: "t" }),
    ).toEqual({ unknown: { why: "Refused" } });
  });

  it("reads both from the fake forge's directory", async () => {
    const dir = mkdtempSync(join(tmpdir(), "thurstack-fake-forge-"));
    writeFileSync(join(dir, "account.json"), JSON.stringify({ login: "reviewer" }));
    writeFileSync(join(dir, "commits.json"), JSON.stringify({ abc: 42 }));
    const forge = { listing: "fake", host: "forge.test" };
    const env = { THURSTACK_FAKE_FORGE_DIR: dir };
    expect(await observe({ op: "whoami", forge }, env)).toEqual({ known: { login: "reviewer" } });
    expect(
      await observe({ op: "readHeadDate", forge, project: "acme/app", head: "abc" }, env),
    ).toEqual({ known: { headAt: 42 } });
  });
});

describe("the GitLab listing", () => {
  it("maps open merge requests", async () => {
    let path = "";
    const base = await serve((req, res) => {
      path = String(req.url);
      json(res, [
        {
          iid: 3,
          web_url: "https://forge.test/acme/app/-/merge_requests/3",
          sha: "b".repeat(40),
          target_branch: "main",
          draft: false,
          author: { username: "alice" },
          labels: ["ready"],
          reviewers: [{ username: "bob" }],
          description: "",
        },
        {
          iid: 4,
          web_url: "https://forge.test/acme/app/-/merge_requests/4",
          sha: "b".repeat(40),
          target_branch: "main",
          draft: false,
          author: { username: "ghost" },
          labels: [],
          reviewers: [],
          description: "",
        },
      ]);
    });
    expect(await observe(list("gitlab", base), { FORGE_TOKEN: "t" })).toEqual({
      known: {
        changes: [
          change(3, {
            url: "https://forge.test/acme/app/-/merge_requests/3",
            head: "b".repeat(40),
            labels: ["ready"],
            requestedReviewers: ["bob"],
          }),
          change(4, {
            url: "https://forge.test/acme/app/-/merge_requests/4",
            head: "b".repeat(40),
            author: "ghost",
            deleted: true,
          }),
        ],
      },
    });
    expect(path).toBe("/projects/acme%2Fapp/merge_requests?state=opened&per_page=100");
  });
});

describe("observe", () => {
  it("is Unknown for a listing no adapter serves", async () => {
    expect(await observe(list("nowhere"), {})).toEqual({
      unknown: { why: "no forge listing adapter nowhere" },
    });
  });
});
