import { describe, expect, it } from "vitest";
import { LABEL_REVIEW_SOURCE, LABEL_SOURCE, reviewName } from "../src/names.ts";
import { probes, reconcile as reconcileWithReads } from "../src/review-source.ts";
import type { J } from "../src/protocol.ts";
import {
  HEAD1,
  HEAD2,
  NOW,
  change,
  changeRequest,
  listed,
  request,
  review,
  source,
  task,
} from "./objects.ts";

const storeAnswers = { reviews: { known: [] }, builds: { known: [] } };
const NAME_1 = reviewName("forge.test", "acme/app", 1);

function reconcile(req: J): J {
  const observations = { ...req.observations };
  for (const [id, answer] of Object.entries<J>(req.observations ?? {})) {
    if (!id.startsWith("list/") || !answer?.known) continue;
    for (const listedChange of answer.known.changes) {
      observations[`review/${id.slice(5)}#${listedChange.number}`] ??= { known: null };
    }
  }
  return reconcileWithReads({ ...req, observations });
}

function createdNames(plan: J): string[] {
  return (plan.creates ?? []).map((o: J) => o.metadata.name);
}

describe("ReviewSource probes", () => {
  it("reads its Reviews and the build Tasks that ask it for a review first", () => {
    expect(probes(request(source()))).toEqual([
      { id: "reviews", type: "list", kind: "Review", labels: { [LABEL_SOURCE]: "app" } },
      { id: "builds", type: "list", kind: "Task", labels: { [LABEL_REVIEW_SOURCE]: "app" } },
    ]);
  });

  it("then lists each due repository and reads each declared change", () => {
    const build = task("build-1", {}, { declared: [{ kind: "ChangeRequest", name: "cr-7" }] });
    const got = probes(request(source(), { ...storeAnswers, builds: { known: [build] } }));
    expect(got).toEqual([
      {
        id: "list/acme/app",
        type: "plugin",
        request: {
          op: "listOpenChanges",
          forge: { listing: "fake", host: "forge.test" },
          project: "acme/app",
        },
      },
      { id: "cr/cr-7", type: "object", kind: "ChangeRequest", name: "cr-7" },
    ]);
  });

  it("does not list a repository listed less than pollMs ago", () => {
    const listedNow = source({}, { repositories: { "acme/app": { listedAt: NOW - 1000 } } });
    expect(probes(request(listedNow, storeAnswers))).toEqual([]);
  });
});

describe("ReviewSource reconcile", () => {
  it("creates one Review per open change the filters admit", () => {
    const plan = reconcile(
      request(source(), {
        ...storeAnswers,
        "list/acme/app": listed([
          change(1),
          change(2, { draft: true }),
          change(3, { bot: true }),
          change(4, { workerMark: "uid-build" }),
          change(5, { labels: ["no-review"] }),
        ]),
      }),
    );
    const sourceWithFilters = source({ filters: { labels: { exclude: ["no-review"] } } });
    const filtered = reconcile(
      request(sourceWithFilters, {
        ...storeAnswers,
        "list/acme/app": listed([change(1), change(5, { labels: ["no-review"] })]),
      }),
    );

    expect(createdNames(plan)).toEqual([NAME_1, reviewName("forge.test", "acme/app", 5)]);
    expect(plan.creates[0]).toEqual({
      apiVersion: "fleet/v1alpha1",
      kind: "Review",
      metadata: { name: NAME_1, labels: { [LABEL_SOURCE]: "app" } },
      spec: {
        source: "app",
        change: {
          host: "forge.test",
          project: "acme/app",
          number: 1,
          url: "https://forge.test/acme/app/pull/1",
        },
        workspace: ["git+https://forge.test/acme/app.git"],
      },
    });
    expect(plan.status.changes["acme/app#2"].excluded).toBe("draft");
    expect(plan.status.changes["acme/app#3"].excluded).toBe("bot");
    expect(plan.status.changes["acme/app#4"].excluded).toBe("worker");
    expect(createdNames(filtered)).toEqual([NAME_1]);
  });

  it("reviews a worker's change when workerChanges is on", () => {
    const plan = reconcile(
      request(source({ filters: { workerChanges: true } }), {
        ...storeAnswers,
        "list/acme/app": listed([change(4, { workerMark: "uid-build" })]),
      }),
    );
    expect(createdNames(plan)).toEqual([reviewName("forge.test", "acme/app", 4)]);
  });

  it("only admits changes that request the configured reviewer", () => {
    const plan = reconcile(
      request(source({ filters: { requestedReviewer: "Bob" } }), {
        ...storeAnswers,
        "list/acme/app": listed([change(1), change(2, { requestedReviewers: ["bob"] })]),
      }),
    );
    expect(createdNames(plan)).toEqual([reviewName("forge.test", "acme/app", 2)]);
  });

  it("never creates a Review that exists", () => {
    const plan = reconcile(
      request(source(), {
        ...storeAnswers,
        reviews: { known: [review({}, {}, { name: NAME_1 })] },
        "list/acme/app": listed([change(1)]),
      }),
    );
    expect(plan.creates).toBeUndefined();
    expect(plan.status.changes["acme/app#1"].review).toBe(NAME_1);
  });

  it("keeps the last entries and creates nothing when a listing is Unknown", () => {
    const old = {
      repositories: { "acme/app": { listedAt: NOW - 600_000 } },
      changes: {
        "acme/app#1": { project: "acme/app", number: 1, url: "u", head: HEAD1, base: "main" },
      },
    };
    const plan = reconcile(
      request(source({}, old), {
        ...storeAnswers,
        "list/acme/app": { unknown: { why: "Throttled" } },
      }),
    );
    expect(plan.creates).toBeUndefined();
    expect(plan.status.changes).toEqual(old.changes);
    expect(plan.status.repositories["acme/app"]).toEqual({
      listedAt: NOW - 600_000,
      unknown: { why: "Throttled", at: NOW },
    });
    expect(plan.status.conditions.find((c: J) => c.type === "Listed").status).toBe("False");
  });

  it("creates the review as soon as a build Task declares its change, before its result", () => {
    const build = task(
      "build-1",
      { workspace: ["git+https://forge.test/acme/app.git#main"] },
      { phase: "Briefed", declared: [{ kind: "ChangeRequest", name: "cr-7", url: "u" }] },
      { labels: { [LABEL_REVIEW_SOURCE]: "app" } },
    );
    const plan = reconcile(
      request(source({ repositories: [] }), {
        ...storeAnswers,
        builds: { known: [build] },
        "cr/cr-7": { known: changeRequest("cr-7", "draft") },
      }),
    );
    expect(plan.creates).toEqual([
      {
        apiVersion: "fleet/v1alpha1",
        kind: "Review",
        metadata: {
          name: reviewName("forge.test", "acme/app", 7),
          labels: { [LABEL_SOURCE]: "app" },
        },
        spec: {
          source: "app",
          change: {
            host: "forge.test",
            project: "acme/app",
            number: 7,
            url: "https://forge.test/acme/app/pull/7",
          },
          workspace: ["git+https://forge.test/acme/app.git#main"],
          changeRequest: "cr-7",
          build: "build-1",
        },
      },
    ]);
  });

  it("looks again soon while a build Task has not declared its change", () => {
    const waiting = task("build-1", {}, { phase: "Briefed" });
    const plan = reconcile(
      request(source({ repositories: [] }), { ...storeAnswers, builds: { known: [waiting] } }),
    );
    expect(plan.notBefore).toBe(NOW + 10_000);
  });

  it("does not create a listed change twice when a build Task already declared it", () => {
    const build = task("build-1", {}, { declared: [{ kind: "ChangeRequest", name: "cr-7" }] });
    const plan = reconcile(
      request(source({ filters: { workerChanges: true } }), {
        ...storeAnswers,
        builds: { known: [build] },
        "cr/cr-7": { known: changeRequest("cr-7", "open") },
        "list/acme/app": listed([change(7, { workerMark: "uid-build-1" })]),
      }),
    );
    expect(createdNames(plan)).toEqual([reviewName("forge.test", "acme/app", 7)]);
    expect(plan.creates[0].spec.changeRequest).toBe("cr-7");
  });

  it("waits a full poll when the store could not be read", () => {
    const plan = reconcile(
      request(source(), { reviews: { unknown: { why: "Unreadable" } }, builds: { known: [] } }),
    );
    expect(plan.creates).toBeUndefined();
    expect(plan.notBefore).toBe(NOW + 300_000);
    expect(plan.status.conditions.map((c: J) => [c.type, c.status, c.reason])).toEqual([
      ["Listed", "False", "StoreUnknown"],
      ["NeedsAttention", "True", "StoreUnknown"],
    ]);
  });
});

describe("ReviewSource filters on the account, deleted authors and head age", () => {
  const DAY = 86_400_000;
  const withToken = (filters: J, status: J = {}) =>
    source(
      { forge: { listing: "fake", host: "forge.test", tokenEnv: "FORGE_TOKEN" }, filters },
      status,
    );
  const excluded = (plan: J) =>
    Object.values<J>(plan.status.changes).map((entry) => [entry.number, entry.excluded ?? null]);

  it("reads the token's login once a day, only to skip its own changes", () => {
    const whoami = {
      id: "whoami",
      type: "plugin",
      request: {
        op: "whoami",
        forge: { listing: "fake", host: "forge.test", tokenEnv: "FORGE_TOKEN" },
      },
    };
    expect(probes(request(withToken({ ownChanges: false }), storeAnswers))[0]).toEqual(whoami);
    const fresh = {
      account: { login: "reviewer", checkedAt: NOW - 1000, tokenEnv: "FORGE_TOKEN" },
    };
    expect(probes(request(withToken({ ownChanges: false }, fresh), storeAnswers))[0].id).toBe(
      "list/acme/app",
    );
    expect(probes(request(withToken({}), storeAnswers))[0].id).toBe("list/acme/app");
    const named = source({
      forge: { listing: "fake", host: "forge.test", tokenEnv: "T", login: "reviewer" },
      filters: { ownChanges: false },
    });
    expect(probes(request(named, storeAnswers))[0].id).toBe("list/acme/app");
  });

  it("skips its own changes, ignoring case and a bot suffix, and every change while the login is Unknown", () => {
    const changes = listed([change(1), change(2, { author: "REVIEWER[bot]" })]);
    const known = reconcile(
      request(withToken({ ownChanges: false }), {
        ...storeAnswers,
        whoami: { known: { login: "reviewer" } },
        "list/acme/app": changes,
      }),
    );
    const unknown = reconcile(
      request(withToken({ ownChanges: false }), {
        ...storeAnswers,
        whoami: { unknown: { why: "Refused" } },
        "list/acme/app": changes,
      }),
    );

    expect(known.status.account).toEqual({
      login: "reviewer",
      checkedAt: NOW,
      tokenEnv: "FORGE_TOKEN",
    });
    expect(excluded(known)).toEqual([
      [1, null],
      [2, "own"],
    ]);
    expect(excluded(unknown)).toEqual([
      [1, "account"],
      [2, "account"],
    ]);
  });

  it("uses forge.login as the account without asking the forge", () => {
    const named = source({
      forge: { listing: "fake", host: "forge.test", tokenEnv: "T", login: "reviewer" },
      filters: { ownChanges: false },
    });
    const plan = reconcile(
      request(named, {
        ...storeAnswers,
        "list/acme/app": listed([change(1), change(2, { author: "reviewer" })]),
      }),
    );
    expect(excluded(plan)).toEqual([
      [1, null],
      [2, "own"],
    ]);
  });

  it("keeps the login it read between daily reads", () => {
    const checked = {
      account: { login: "reviewer", checkedAt: NOW - 3_600_000, tokenEnv: "FORGE_TOKEN" },
    };
    const plan = reconcile(
      request(withToken({ ownChanges: false }, checked), {
        ...storeAnswers,
        "list/acme/app": listed([change(1), change(2, { author: "reviewer" })]),
      }),
    );
    expect(plan.status.account).toEqual(checked.account);
    expect(excluded(plan)).toEqual([
      [1, null],
      [2, "own"],
    ]);
  });

  it("says when the token's login cannot be read, and asks again only after pollMs", () => {
    const plan = reconcile(
      request(withToken({ ownChanges: false }), {
        ...storeAnswers,
        whoami: { unknown: { why: "Refused" } },
        "list/acme/app": listed([change(1)]),
      }),
    );
    const soon = request(withToken({ ownChanges: false }, plan.status), storeAnswers);
    const later = request(withToken({ ownChanges: false }, plan.status), storeAnswers);
    later.now = NOW + 300_000;

    expect(plan.status.account).toEqual({
      tokenEnv: "FORGE_TOKEN",
      unknown: { why: "Refused", at: NOW },
    });
    expect(plan.status.conditions).toContainEqual(
      expect.objectContaining({
        type: "NeedsAttention",
        status: "True",
        reason: "AccountUnknown",
        message: "the token's login could not be read: Refused",
      }),
    );
    expect(probes(soon).map((probe) => probe.id)).not.toContain("whoami");
    expect(probes(later)[0].id).toBe("whoami");
  });

  it("keeps the changes still waiting for a review when it cuts status to 200", () => {
    const stale = source({ filters: { staleAfterDays: 14 } });
    const drafts = Array.from({ length: 150 }, (_, at) => change(100 + at, { draft: true }));
    const eligible = Array.from({ length: 100 }, (_, at) => change(300 + at));
    const listing = listed([...drafts, ...eligible]);
    const dates = Object.fromEntries(
      eligible.map((c) => [`headAt/acme/app#${c.number}`, { known: { headAt: NOW } }]),
    );
    const plan = reconcile(request(stale, { ...storeAnswers, "list/acme/app": listing, ...dates }));
    const again = source({ filters: { staleAfterDays: 14 } }, plan.status);

    expect(Object.keys(plan.status.changes)).toHaveLength(200);
    for (const c of eligible) expect(plan.status.changes[`acme/app#${c.number}`]).toBeDefined();
    const reads = probes(request(again, { ...storeAnswers, "list/acme/app": listing }));
    expect(reads.filter((probe: J) => probe.request?.op === "readHeadDate")).toEqual([]);
  });

  it("keeps the head dates of a repository it did not list this pass", () => {
    const two = source({
      filters: { staleAfterDays: 14 },
      repositories: [
        { project: "acme/app", url: "https://forge.test/acme/app.git" },
        { project: "acme/lib", url: "https://forge.test/acme/lib.git" },
      ],
    });
    const dated = { "acme/lib#1": { head: HEAD1, at: NOW - 1000 } };
    const plan = reconcileWithReads(
      request(
        source(two.spec, { headDates: dated, repositories: { "acme/lib": { listedAt: NOW } } }),
        {
          ...storeAnswers,
          "list/acme/app": listed([]),
        },
      ),
    );
    expect(plan.status.headDates).toEqual(dated);
  });

  it("keeps every reviewed change when a build's Review takes it past 200", () => {
    const numbers = Array.from({ length: 201 }, (_, at) => at + 1).filter((n) => n !== 7);
    const build = task(
      "build-1",
      {},
      { phase: "Briefed", declared: [{ kind: "ChangeRequest", name: "cr-7", url: "u" }] },
      { labels: { [LABEL_REVIEW_SOURCE]: "app" } },
    );
    const plan = reconcile(
      request(source(), {
        ...storeAnswers,
        reviews: {
          known: numbers.map((number) =>
            review({}, {}, { name: reviewName("forge.test", "acme/app", number) }),
          ),
        },
        builds: { known: [build] },
        "cr/cr-7": { known: changeRequest("cr-7", "draft") },
        "list/acme/app": listed([...numbers, 7].map((number) => change(number))),
      }),
    );
    expect(createdNames(plan)).toEqual([reviewName("forge.test", "acme/app", 7)]);
    for (const number of [...numbers, 7]) {
      expect(plan.status.changes[`acme/app#${number}`]?.review).toBeDefined();
    }
  });

  it("keeps every reviewed change in status and creates no Review past 200", () => {
    const numbers = Array.from({ length: 250 }, (_, at) => at + 1);
    const reviews = (count: number) => ({
      known: numbers
        .slice(-count)
        .map((number) => review({}, {}, { name: reviewName("forge.test", "acme/app", number) })),
    });
    const listing = listed(numbers.map((number) => change(number)));
    const almost = reconcile(
      request(source(), { ...storeAnswers, reviews: reviews(190), "list/acme/app": listing }),
    );
    const full = reconcile(
      request(source(), { ...storeAnswers, reviews: reviews(200), "list/acme/app": listing }),
    );

    for (const number of numbers.slice(-190)) {
      expect(almost.status.changes[`acme/app#${number}`]?.review).toBeDefined();
    }
    expect(createdNames(almost)).toHaveLength(10);
    expect(Object.keys(almost.status.changes)).toHaveLength(200);
    expect(full.creates).toBeUndefined();
    expect(full.notBefore).toBe(NOW + 300_000);
  });

  it("keeps saying Overlap while the listing is Unknown", () => {
    const theirs = review({ source: "other" }, {}, { name: NAME_1 });
    const first = reconcile(
      request(source(), {
        ...storeAnswers,
        "list/acme/app": listed([change(1)]),
        "review/acme/app#1": { known: theirs },
      }),
    );
    const outage = reconcileWithReads(
      request(source({}, first.status), {
        ...storeAnswers,
        "list/acme/app": { unknown: { why: "Unavailable" } },
      }),
    );
    expect(outage.status.conditions.find((c: J) => c.type === "Overlap")).toMatchObject({
      status: "True",
      message: "acme/app#1",
    });
  });

  it("reads the login again when the token changes", () => {
    const checked = {
      account: { login: "old-bot", checkedAt: NOW - 1000, tokenEnv: "FORGE_TOKEN" },
    };
    const switched = source(
      {
        forge: { listing: "fake", host: "forge.test", tokenEnv: "NEW_TOKEN" },
        filters: { ownChanges: false },
      },
      checked,
    );
    expect(probes(request(switched, storeAnswers))[0].id).toBe("whoami");
    const plan = reconcile(
      request(switched, {
        ...storeAnswers,
        whoami: { unknown: { why: "Refused" } },
        "list/acme/app": listed([change(1, { author: "old-bot" })]),
      }),
    );
    expect(excluded(plan)).toEqual([[1, "account"]]);
  });

  describe("with more than 200 stale changes and one fresh change that sorts last", () => {
    const stale = source({ filters: { staleAfterDays: 14 } });
    const old = Array.from({ length: 250 }, (_, at) => change(at + 1));
    const listing = listed([...old, change(999)]);
    const dates = Object.fromEntries([
      ...old.map((c) => [`headAt/acme/app#${c.number}`, { known: { headAt: NOW - 30 * DAY } }]),
      ["headAt/acme/app#999", { known: { headAt: NOW } }],
    ]);
    const listedPass = reconcileWithReads(
      request(stale, { ...storeAnswers, "list/acme/app": listing, ...dates }),
    );
    const next = source({ filters: { staleAfterDays: 14 } }, listedPass.status);
    const attentionOf = (plan: J) =>
      plan.status.conditions.find((c: J) => c.type === "NeedsAttention");

    it("reads the fresh change's Review on the next pass", () => {
      expect(probes(request(next, storeAnswers)).map((probe: J) => probe.id)).toContain(
        "review/acme/app#999",
      );
    });

    it("says TooMany on the passes between listings too", () => {
      const between = reconcileWithReads(request(next, storeAnswers));
      expect(attentionOf(listedPass)).toMatchObject({ status: "True", reason: "TooMany" });
      expect(attentionOf(between)).toMatchObject({ status: "True", reason: "TooMany" });
    });

    it("does not read their head dates again on the next listing", () => {
      const relisted = probes(request(next, { ...storeAnswers, "list/acme/app": listing }));
      expect(relisted.filter((probe: J) => probe.request?.op === "readHeadDate")).toEqual([]);
    });
  });

  it("skips a change whose author was deleted when deletedAuthors is off", () => {
    const plan = reconcile(
      request(source({ filters: { deletedAuthors: false } }), {
        ...storeAnswers,
        "list/acme/app": listed([change(1, { author: "", deleted: true })]),
      }),
    );
    expect(excluded(plan)).toEqual([[1, "deleted"]]);
  });

  it("reads each new head's date once, and skips a head older than staleAfterDays", () => {
    const stale = source({ filters: { staleAfterDays: 14 } });
    const listing = listed([change(1), change(2, { head: HEAD2 })]);
    const readHeadDate = (number: number, head: string) => ({
      id: `headAt/acme/app#${number}`,
      type: "plugin",
      request: { op: "readHeadDate", forge: stale.spec.forge, project: "acme/app", head },
    });
    expect(probes(request(stale, { ...storeAnswers, "list/acme/app": listing }))).toEqual([
      readHeadDate(1, HEAD1),
      readHeadDate(2, HEAD2),
    ]);
    expect(
      probes(
        request(stale, {
          ...storeAnswers,
          "list/acme/app": listing,
          "headAt/acme/app#1": { known: { headAt: NOW } },
        }),
      ),
    ).toEqual([]);

    const plan = reconcile(
      request(stale, {
        ...storeAnswers,
        "list/acme/app": listing,
        "headAt/acme/app#1": { known: { headAt: NOW - 30 * DAY } },
        "headAt/acme/app#2": { unknown: { why: "Unavailable" } },
      }),
    );
    expect(excluded(plan)).toEqual([
      [1, "stale"],
      [2, "head-date"],
    ]);
    expect(createdNames(plan)).toEqual([]);

    const again = source({ filters: { staleAfterDays: 14 } }, plan.status);
    expect(probes(request(again, { ...storeAnswers, "list/acme/app": listing }))).toEqual([
      readHeadDate(2, HEAD2),
    ]);

    const pushed = listed([change(1, { head: HEAD2 }), change(2, { head: HEAD2 })]);
    expect(probes(request(again, { ...storeAnswers, "list/acme/app": pushed }))).toEqual([
      readHeadDate(1, HEAD2),
      readHeadDate(2, HEAD2),
    ]);
  });

  it("reads at most 100 Reviews and 100 head dates a pass, within three probe rounds", () => {
    const numbers = Array.from({ length: 250 }, (_, at) => at + 1);
    const waiting = Object.fromEntries(
      numbers.map((number) => [`acme/app#${number}`, { project: "acme/app", number }]),
    );
    const stale = source({ filters: { staleAfterDays: 14 } }, { changes: waiting });
    const many = listed(numbers.map((number) => change(number, { head: HEAD2 })));
    const second = probes(request(stale, storeAnswers));
    const reads = Object.fromEntries(second.map((probe: J) => [probe.id, { known: null }]));
    const third = probes(request(stale, { ...storeAnswers, ...reads, "list/acme/app": many }));
    const dates = Object.fromEntries(third.map((probe: J) => [probe.id, { known: null }]));

    expect(second.map((probe: J) => probe.kind ?? probe.request.op)).toEqual([
      "listOpenChanges",
      ...Array(100).fill("Review"),
    ]);
    expect(third.map((probe: J) => probe.request.op)).toEqual(Array(100).fill("readHeadDate"));
    expect(
      probes(request(stale, { ...storeAnswers, ...reads, ...dates, "list/acme/app": many })),
    ).toEqual([]);
  });

  it("lists, reads and creates nothing while suspended", () => {
    const refused = { type: "NeedsAttention", status: "True", reason: "VerbRefused" };
    const suspended = source({ suspend: true }, { changes: { kept: true }, conditions: [refused] });
    expect(probes(request(suspended, storeAnswers))).toEqual([]);
    const plan = reconcile(request(suspended, storeAnswers));
    expect(plan.creates).toBeUndefined();
    expect(plan.status).toMatchObject({ phase: "Suspended", changes: { kept: true } });
    expect(plan.status.conditions).toMatchObject([{ type: "NeedsAttention", status: "False" }]);
  });

  it("leaves a change another source already reviews to it, and says so", () => {
    const theirs = review({ source: "other" }, {}, { name: NAME_1 });
    const plan = reconcile(
      request(source(), {
        ...storeAnswers,
        "list/acme/app": listed([change(1)]),
        "review/acme/app#1": { known: theirs },
      }),
    );
    const unread = reconcileWithReads(
      request(source(), { ...storeAnswers, "list/acme/app": listed([change(1)]) }),
    );
    expect(plan.creates).toBeUndefined();
    expect(unread.creates).toBeUndefined();
    expect(unread.notBefore).toBe(NOW + 5_000);
    expect(plan.status.conditions.find((c: J) => c.type === "Overlap")).toMatchObject({
      status: "True",
      reason: "OtherSource",
      message: "acme/app#1",
    });
  });
  it("keeps the Overlap answer between listings and does not look again soon for it", () => {
    const theirs = review({ source: "other" }, {}, { name: NAME_1 });
    const first = reconcile(
      request(source(), {
        ...storeAnswers,
        "list/acme/app": listed([change(1)]),
        "review/acme/app#1": { known: theirs },
      }),
    );
    const between = reconcileWithReads(request(source({}, first.status), storeAnswers));

    expect(between.status.conditions.find((c: J) => c.type === "Overlap")).toMatchObject({
      status: "True",
      message: "acme/app#1",
    });
    expect(between.notBefore).toBe(NOW + 300_000);
  });

  it("reads the Reviews of waiting changes from status, never of drafts or excluded ones", () => {
    const status = {
      changes: {
        "acme/app#1": { project: "acme/app", number: 1, excluded: "draft" },
        "acme/app#2": { project: "acme/app", number: 2, elsewhere: true },
        "acme/app#3": { project: "acme/app", number: 3 },
      },
      repositories: { "acme/app": { listedAt: NOW } },
    };
    expect(probes(request(source({}, status), storeAnswers)).map((probe) => probe.id)).toEqual([
      "review/acme/app#3",
      "review/acme/app#2",
    ]);
  });
});

describe("ReviewSource with a repository named twice", () => {
  const repository = { project: "acme/app", url: "https://forge.test/acme/app.git" };
  const twice = source({ repositories: [repository, { ...repository, targetBranches: ["x"] }] });

  it("lists it once, under one probe id", () => {
    expect(probes(request(twice, storeAnswers)).map((probe) => probe.id)).toEqual([
      "list/acme/app",
    ]);
  });

  it("uses the first entry and raises InvalidSpec", () => {
    const plan = reconcile(
      request(twice, { ...storeAnswers, "list/acme/app": listed([change(1)]) }),
    );
    expect(createdNames(plan)).toEqual([NAME_1]);
    expect(plan.status.conditions).toContainEqual(
      expect.objectContaining({
        type: "NeedsAttention",
        status: "True",
        reason: "InvalidSpec",
        message: "repositories names acme/app twice; the first entry is used",
      }),
    );
  });
});
