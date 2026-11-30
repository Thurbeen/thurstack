import { describe, expect, it } from "vitest";
import { LABEL_REVIEW_SOURCE, LABEL_SOURCE, reviewName } from "../src/names.ts";
import { probes, reconcile } from "../src/review-source.ts";
import type { J } from "../src/protocol.ts";
import {
  HEAD1,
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
