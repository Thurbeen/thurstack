import { describe, expect, it } from "vitest";
import { LABEL_REVIEW, LABEL_SOURCE, ROUTE_LABEL } from "../src/names.ts";
import { probes, reconcile } from "../src/review.ts";
import type { J } from "../src/protocol.ts";
import { HEAD1, HEAD2, NOW, changeRequest, request, review, source, task } from "./objects.ts";

const listing = (head = HEAD1, listedAt = NOW - 1000) => ({
  repositories: { "acme/app": { listedAt } },
  changes: {
    "acme/app#1": { project: "acme/app", number: 1, url: "u", head, base: "main" },
  },
});

function observed(src: J, t: J | null, more: J = {}): J {
  return { source: { known: src }, task: { known: t }, ...more };
}

const reviewTask = (spec: J = {}, status: J = {}, metadata: J = {}) =>
  task("review-1", { dispatch: true, ...spec }, status, {
    labels: { [LABEL_SOURCE]: "app" },
    ...metadata,
  });

describe("Review probes", () => {
  it("reads its source, its Task and, for a build's change, the ChangeRequest", () => {
    expect(probes(request(review({ changeRequest: "cr-7" })))).toEqual([
      { id: "source", type: "object", kind: "ReviewSource", name: "app" },
      { id: "task", type: "object", kind: "Task", name: "review-1" },
      { id: "changeRequest", type: "object", kind: "ChangeRequest", name: "cr-7" },
    ]);
  });

  it("reads the source's review Tasks only while its own waits for dispatch", () => {
    const waiting = observed(source({}, listing()), reviewTask({ dispatch: false }));
    expect(probes(request(review(), waiting))).toEqual([
      { id: "queue", type: "list", kind: "Task", labels: { [LABEL_SOURCE]: "app" } },
    ]);
    expect(probes(request(review(), observed(source({}, listing()), reviewTask())))).toEqual([]);
  });
});

describe("Review dispatched by a person", () => {
  const byPerson = () => source({ dispatch: { by: "person" } }, listing());

  it("never reads the queue nor patches dispatch, and waits Queued", () => {
    const waiting = observed(byPerson(), reviewTask({ dispatch: false }));
    expect(probes(request(review(), waiting))).toEqual([]);
    const plan = reconcile(request(review(), waiting));
    expect(plan.patches).toBeUndefined();
    expect(plan.status.phase).toBe("Queued");
  });

  it("follows a Task a person dispatched as any other", () => {
    const plan = reconcile(request(review(), observed(byPerson(), reviewTask())));
    expect(plan.status.phase).toBe("Reviewing");
  });
});

describe("Review under a suspended source", () => {
  const suspended = (head = HEAD1) => source({ suspend: true }, listing(head));

  it("creates, amends and dispatches nothing", () => {
    expect(reconcile(request(review(), observed(suspended(), null))).creates).toBeUndefined();
    const queued = reviewTask({ dispatch: false });
    const plan = reconcile(
      request(
        review({}, { task: { name: "review-1", head: HEAD1 } }),
        observed(suspended(HEAD2), queued),
      ),
    );
    expect(plan.amends).toBeUndefined();
    expect(plan.patches).toBeUndefined();
    expect(probes(request(review(), observed(suspended(), queued)))).toEqual([]);
  });

  it("still records a result", () => {
    const st = { task: { name: "review-1", uid: "uid-review-1", head: HEAD1 } };
    const done = reviewTask(
      {},
      {
        result: {
          outcome: "shipped",
          generation: 1,
          outputs: { verdict: "approve", confidence: 5 },
        },
      },
    );
    const plan = reconcile(request(review({}, st), observed(suspended(), done)));
    expect(plan.status.reviewed).toMatchObject({ head: HEAD1, verdict: "approve", confidence: 5 });
  });
});

describe("Review reconcile", () => {
  it("creates one suspended Task that runs the review skill in task mode", () => {
    const src = source(
      {
        review: { post: false, engine: "thurview", approveAt: 5 },
        taskConfig: "review",
        route: "eng",
      },
      listing(),
    );
    const plan = reconcile(request(review(), observed(src, null)));
    const [created] = plan.creates;

    expect(created.metadata).toEqual({
      name: "review-1",
      labels: { [LABEL_SOURCE]: "app", [LABEL_REVIEW]: "review-1", [ROUTE_LABEL]: "eng" },
    });
    expect(created.spec.dispatch).toBe(false);
    expect(created.spec.configRef).toEqual({ name: "review" });
    expect(created.spec.workspace).toEqual(["git+https://forge.test/acme/app.git"]);
    expect(created.spec.outputs).toEqual({
      verdict: { type: "string", required: true },
      confidence: { type: "number", required: true },
      findings: { type: "array", required: false },
    });
    expect(created.spec.brief.split("\n")[0]).toBe("Use the thurstack skill. Skill: review.");
    expect(created.spec.brief).toContain(`https://forge.test/acme/app/pull/1 at head ${HEAD1}`);
    for (const line of ["review.mode: task", "review.post: false", "review.approveAt: 5"]) {
      expect(created.spec.brief).toContain(line);
    }
    expect(created.spec.brief).toContain("- review.engine: generic");
    expect(created.spec.brief).not.toContain("thurview");
    expect(plan.status).toMatchObject({
      phase: "Queued",
      head: HEAD1,
      task: { name: "review-1", head: HEAD1 },
    });
  });

  it("posts by default and names the generic engine when the source names none", () => {
    const plan = reconcile(request(review(), observed(source({}, listing()), null)));
    expect(plan.creates[0].spec.brief).toContain("review.post: true");
    expect(plan.creates[0].spec.brief).toContain("- review.engine: generic");
    expect(plan.creates[0].spec.configRef).toBeUndefined();
    expect(plan.creates[0].spec.brief).not.toContain("guidance");
  });

  it("keeps a source that asks for the generic engine off any other review tool", () => {
    const src = source({ review: { engine: "generic" } }, listing());
    const brief = reconcile(request(review(), observed(src, null))).creates[0].spec.brief;
    expect(brief).toContain("- review.engine: generic");
  });

  it("ends the brief with the operator's repository guidance", () => {
    const src = source({ review: { guidance: "Check every migration twice." } }, listing());
    const brief = reconcile(request(review(), observed(src, null))).creates[0].spec.brief;
    expect(brief.split("\n").slice(-3)).toEqual([
      "Repository guidance from the operator:",
      "",
      "Check every migration twice.",
    ]);
  });

  it("dispatches its Task when a capacity slot is free and it is first in line", () => {
    const mine = reviewTask({ dispatch: false }, {}, { creationTimestamp: NOW - 10 });
    const older = task("review-0", {}, {}, { creationTimestamp: NOW - 20 });
    const busy = task("review-9", { dispatch: true }, { phase: "Briefed" });
    const src = source({ capacity: { maxActive: 2 } }, listing());
    const at = (queue: J[]) =>
      reconcile(
        request(
          review({}, { task: { name: "review-1", uid: mine.metadata.uid, head: HEAD1 } }),
          observed(src, mine, { queue: { known: queue } }),
        ),
      );

    expect(at([mine, older]).patches).toEqual([
      { kind: "Task", name: "review-1", uid: mine.metadata.uid, spec: { dispatch: true } },
    ]);
    expect(at([mine, older, busy]).patches).toBeUndefined();
    expect(at([mine, older, busy]).status.phase).toBe("Queued");
  });

  it("amends its Task once per new head, fenced on the Task's generation", () => {
    const st = { task: { name: "review-1", uid: "uid-review-1", head: HEAD1 } };
    const t = reviewTask({}, {}, { generation: 3 });
    const plan = reconcile(request(review({}, st), observed(source({}, listing(HEAD2)), t)));
    const amended = reviewTask(
      { amendments: [{ text: "…", reason: `head ${HEAD2}`, from: "plugin/thurstack" }] },
      {},
      { generation: 4 },
    );
    const again = reconcile(request(review({}, st), observed(source({}, listing(HEAD2)), amended)));

    expect(plan.amends).toEqual([
      {
        task: "review-1",
        uid: "uid-review-1",
        text: expect.stringContaining(HEAD2),
        reason: `head ${HEAD2}`,
        ifGeneration: 3,
      },
    ]);
    expect(plan.status.head).toBe(HEAD2);
    expect(again.amends).toBeUndefined();
  });

  it("records the head each result reviewed and its confidence", () => {
    const st = { task: { name: "review-1", uid: "uid-review-1", head: HEAD1 } };
    const t = reviewTask(
      { amendments: [{ reason: `head ${HEAD2}`, generation: 3, from: "plugin/thurstack" }] },
      {
        result: {
          outcome: "shipped",
          generation: 2,
          outputs: { verdict: "comment", confidence: 4 },
        },
      },
      { generation: 3 },
    );
    const plan = reconcile(request(review({}, st), observed(source({}, listing(HEAD2)), t)));

    expect(plan.status.reviewed).toEqual({
      head: HEAD1,
      generation: 2,
      outcome: "shipped",
      verdict: "comment",
      confidence: 4,
      at: NOW,
    });
    expect(plan.status.phase).toBe("Reviewing");

    const current = reconcile(request(review({}, st), observed(source({}, listing(HEAD1)), t)));
    expect(current.status.phase).toBe("Reviewed");
  });

  it("follows a build's change through its ChangeRequest", () => {
    const st = { task: { name: "review-1", uid: "uid-review-1", head: HEAD1 } };
    const me = review({ changeRequest: "cr-7", build: "build-1" }, st);
    const plan = reconcile(
      request(
        me,
        observed(source({ repositories: [] }), reviewTask(), {
          changeRequest: { known: changeRequest("cr-7", "draft", HEAD2) },
        }),
      ),
    );
    expect(plan.status.head).toBe(HEAD2);
    expect(plan.amends?.[0].reason).toBe(`head ${HEAD2}`);
  });

  it("retires once the change merged: deletes its Task, then itself", () => {
    const me = review({ changeRequest: "cr-7" }, { phase: "Reviewed" });
    const merged = { changeRequest: { known: changeRequest("cr-7", "merged") } };
    const withTask = reconcile(request(me, observed(source(), reviewTask(), merged)));
    const without = reconcile(
      request(review({ changeRequest: "cr-7" }, withTask.status), observed(source(), null, merged)),
    );

    expect(withTask.deletes).toEqual([{ kind: "Task", name: "review-1", uid: "uid-review-1" }]);
    expect(withTask.status.phase).toBe("Retiring");
    expect(without.delete).toBe(true);
  });

  it("retires when a complete listing no longer has its change", () => {
    const gone = {
      repositories: { "acme/app": { listedAt: NOW - 10 } },
      changes: {},
    };
    const plan = reconcile(
      request(review({}, { seenAt: NOW - 100 }), observed(source({}, gone), reviewTask())),
    );
    expect(plan.status.phase).toBe("Retiring");
    expect(plan.deletes).toHaveLength(1);
  });

  it("does not create a second Task for a head whose Task a person deleted", () => {
    const st = { task: { name: "review-1", uid: "uid-review-1", head: HEAD1 } };
    const plan = reconcile(request(review({}, st), observed(source({}, listing()), null)));
    expect(plan.creates).toBeUndefined();
    expect(plan.status.cancelledHead).toBe(HEAD1);

    const next = reconcile(
      request(review({}, plan.status), observed(source({}, listing(HEAD2)), null)),
    );
    expect(next.creates).toHaveLength(1);
  });

  it("deletes its Task before it lets go while deleting", () => {
    const deleting = review({}, {}, { deletionTimestamp: NOW });
    expect(reconcile(request(deleting, observed(source(), reviewTask()))).deletes).toHaveLength(1);
    expect(reconcile(request(deleting, observed(source(), null))).removeFinalizer).toBe(true);
  });

  it("keeps what it knew and says why while its source or Task is Unknown", () => {
    const known = {
      phase: "Reviewing",
      head: HEAD1,
      notBefore: 1,
      effects: {},
      host: { observedAt: 1 },
      conditions: [
        { type: "Reviewed", status: "False", reason: "NotYet", message: "", lastTransitionTime: 1 },
      ],
    };
    const plan = reconcile(
      request(review({}, known), { source: { unknown: { why: "x" } }, task: { known: null } }),
    );
    expect(plan).toEqual({
      notBefore: NOW + 60_000,
      status: {
        phase: "Reviewing",
        head: HEAD1,
        conditions: [
          {
            type: "NeedsAttention",
            status: "True",
            reason: "StoreUnknown",
            message: "x",
            lastTransitionTime: NOW,
          },
          known.conditions[0],
        ],
      },
    });
  });

  it("says which verb the manager refused on the last pass", () => {
    const refused = {
      host: { verbs: [{ error: "forbidden: Task/review-1 exists and is not this plugin's" }] },
    };
    const plan = reconcile(request(review({}, refused), observed(source({}, listing()), null)));
    expect(plan.status.conditions).toContainEqual(
      expect.objectContaining({
        type: "NeedsAttention",
        status: "True",
        reason: "VerbRefused",
        message: "forbidden: Task/review-1 exists and is not this plugin's",
      }),
    );
  });
});
