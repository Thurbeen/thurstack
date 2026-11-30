import { exclusion, type Account, type Moment } from "./filters.ts";
import { LABEL_REVIEW_SOURCE, LABEL_SOURCE, changeKey, reviewName } from "./names.ts";
import type { OpenChange } from "./ports/forge-listing.ts";
import {
  condition,
  isDeleting,
  needsAttention,
  read,
  refusedVerb,
  type J,
  type Trouble,
} from "./protocol.ts";
import { repeatedProjects, sourceSpec, type Repository, type SourceSpec } from "./source-spec.ts";

const BUILD_FOLLOW_MS = 10_000;
const MORE_TO_CREATE_MS = 5_000;
const MAX_CREATES = 20;
const MAX_CHANGES = 200;
const MAX_HEAD_DATE_READS = 100;
const MAX_REVIEW_READS = 100;
const ACCOUNT_FRESH_MS = 86_400_000;
const MAX_HEAD_DATES = 1000;

type RepositoryStatus = {
  listedAt?: number;
  open?: number;
  unknown?: { why: string; at: number };
};
type HeadDate = { head: string; at: number };
type ChangeEntry = {
  project: string;
  number: number;
  url: string;
  head: string;
  base: string;
  excluded?: string;
  headAt?: number;
  review?: string;
  elsewhere?: boolean;
};

export function probes(req: J): J[] {
  const me = req.object;
  const observations = req.observations ?? {};
  const name = me.metadata.name;
  const store = [
    { id: "reviews", type: "list", kind: "Review", labels: { [LABEL_SOURCE]: name } },
    { id: "builds", type: "list", kind: "Task", labels: { [LABEL_REVIEW_SOURCE]: name } },
  ].filter((probe) => !(probe.id in observations));
  if (store.length) return store;

  const spec = sourceSpec(me.spec);
  if (spec.suspend) return [];
  const now = Number(req.now);
  const account =
    needsWhoami(spec, me.status, now) && !("whoami" in observations)
      ? [{ id: "whoami", type: "plugin", request: { op: "whoami", forge: spec.forge } }]
      : [];
  const listings = spec.repositories
    .filter((repo) => !(listingId(repo.project) in observations))
    .filter((repo) => isDue(me.status?.repositories?.[repo.project], now, spec.pollMs))
    .map((repo) => ({
      id: listingId(repo.project),
      type: "plugin",
      request: { op: "listOpenChanges", forge: spec.forge, project: repo.project },
    }));
  const builds = read<J[]>(observations.builds);
  const declared = (builds.ok ? builds.value : [])
    .filter((build) => !isDeleting(build))
    .flatMap(declaredChangeRequests)
    .filter((cr) => !(crId(cr) in observations))
    .map((cr) => ({ id: crId(cr), type: "object", kind: "ChangeRequest", name: cr }));
  return [
    ...account,
    ...listings,
    ...declared,
    ...waitingReviewReads(me, spec, observations),
    ...headDateReads(me, spec, observations, now),
  ];
}

function waitingReviewReads(me: J, spec: SourceSpec, observations: J): J[] {
  if (Object.keys(observations).some((id) => id.startsWith(REVIEW_PREFIX))) return [];
  const own = ownReviewNames(observations);
  const entries = Object.entries<ChangeEntry>(me.status?.changes ?? {})
    .filter(([, entry]) => spec.repositories.some((repo) => repo.project === entry.project))
    .filter(([, entry]) => !entry.excluded && !isStale(me.status?.repositories?.[entry.project]))
    .filter(([, entry]) => !own.has(reviewName(spec.forge.host, entry.project, entry.number)))
    .sort(([a, x], [b, y]) => Number(!!x.elsewhere) - Number(!!y.elsewhere) || a.localeCompare(b));
  return entries.slice(0, MAX_REVIEW_READS).map(([key, entry]) => ({
    id: `${REVIEW_PREFIX}${key}`,
    type: "object",
    kind: "Review",
    name: reviewName(spec.forge.host, entry.project, entry.number),
  }));
}

function headDateReads(me: J, spec: SourceSpec, observations: J, now: number): J[] {
  if (!spec.filters.staleAfterDays) return [];
  if (Object.keys(observations).some((id) => id.startsWith(HEAD_AT_PREFIX))) return [];
  const own = ownReviewNames(observations);
  const moment = {
    account: filterAccount(spec, accountOf(spec, me.status ?? {}, observations, now)),
    now,
  };
  return spec.repositories
    .flatMap((repo) => {
      const listing = read<{ changes: OpenChange[] }>(observations[listingId(repo.project)]);
      return listing.ok ? listing.value.changes.map((change) => ({ repo, change })) : [];
    })
    .filter(
      ({ repo, change }) => !own.has(reviewName(spec.forge.host, repo.project, change.number)),
    )
    .filter(({ repo, change }) => !change.headAt && !knownHeadAt(me.status, repo.project, change))
    .filter(
      ({ repo, change }) => !exclusion({ ...change, headAt: now }, spec.filters, repo, moment),
    )
    .sort((a, b) =>
      changeKey(a.repo.project, a.change.number).localeCompare(
        changeKey(b.repo.project, b.change.number),
      ),
    )
    .slice(0, MAX_HEAD_DATE_READS)
    .map(({ repo, change }) => ({
      id: headAtId(repo.project, change.number),
      type: "plugin",
      request: { op: "readHeadDate", forge: spec.forge, project: repo.project, head: change.head },
    }));
}

function ownReviewNames(observations: J): Set<string> {
  const reviews = read<J[]>(observations.reviews);
  return new Set(reviews.ok ? reviews.value.map((r) => r.metadata?.name) : []);
}

function needsWhoami(spec: SourceSpec, status: J, now: number): boolean {
  if (spec.filters.ownChanges || spec.forge.login || !spec.forge.tokenEnv) return false;
  const account = accountFor(spec, status);
  if (account?.unknown && now - account.unknown.at < spec.pollMs) return false;
  return !(account?.checkedAt && now - account.checkedAt < ACCOUNT_FRESH_MS);
}

function knownHeadAt(status: J, project: string, change: OpenChange): number | undefined {
  const key = changeKey(project, change.number);
  const dated: HeadDate | undefined = status?.headDates?.[key];
  if (dated?.head === change.head) return dated.at;
  const previous: ChangeEntry | undefined = status?.changes?.[key];
  return previous?.head === change.head ? previous.headAt : undefined;
}

function accountOf(spec: SourceSpec, old: J, observations: J, now: number): J | null {
  if (spec.forge.login) return { login: spec.forge.login };
  const tokenEnv = spec.forge.tokenEnv;
  const previous = accountFor(spec, old);
  const checked = previous?.checkedAt
    ? { login: previous.login, checkedAt: previous.checkedAt, tokenEnv }
    : { tokenEnv };
  const whoami = read<{ login: string }>(observations.whoami);
  if (whoami.ok) return { login: whoami.value.login, checkedAt: now, tokenEnv };
  if (observations.whoami) return { ...checked, unknown: { why: whoami.why, at: now } };
  if (previous?.unknown) return { ...checked, unknown: previous.unknown };
  return previous?.checkedAt ? checked : null;
}

function accountFor(spec: SourceSpec, status: J): J | undefined {
  const account = status?.account;
  return account?.tokenEnv === spec.forge.tokenEnv ? account : undefined;
}

function filterAccount(spec: SourceSpec, account: J | null): Account {
  if (account?.login) return { login: account.login };
  return spec.forge.tokenEnv ? "unknown" : "none";
}

export function reconcile(req: J): J {
  const me = req.object;
  const observations = req.observations ?? {};
  const now = Number(req.now);
  const spec = sourceSpec(me.spec);
  const old = me.status ?? {};
  const reviews = read<J[]>(observations.reviews);
  const builds = read<J[]>(observations.builds);

  if (!reviews.ok || !builds.ok) {
    const why = reviews.ok ? (builds as { why: string }).why : reviews.why;
    return {
      status: {
        phase: "Listing",
        observedGeneration: me.metadata.generation,
        repositories: old.repositories ?? {},
        changes: old.changes ?? {},
        headDates: old.headDates ?? {},
        conditions: [
          condition(old.conditions, "Listed", false, "StoreUnknown", why, now),
          needsAttention(old.conditions, [{ reason: "StoreUnknown", message: why }], now),
        ],
      },
      notBefore: now + spec.pollMs,
    };
  }

  if (spec.suspend) {
    return {
      status: {
        phase: "Suspended",
        observedGeneration: me.metadata.generation,
        ...(old.account ? { account: old.account } : {}),
        repositories: old.repositories ?? {},
        changes: old.changes ?? {},
        headDates: old.headDates ?? {},
        conditions: [
          ...(old.conditions ?? []).filter((c: J) => c.type !== "NeedsAttention"),
          needsAttention(old.conditions, [repeatedRepository(me.spec)], now),
        ],
      },
      notBefore: now + spec.pollMs,
    };
  }

  const account = accountOf(spec, old, observations, now);
  const { repositories, changes, relisted } = mergeListings(spec, old, observations, {
    account: filterAccount(spec, account),
    now,
  });
  const existing = new Set(reviews.value.map((r) => r.metadata?.name));
  const overlap: string[] = [];
  let unchecked = 0;
  const fromBuilds = buildReviews(me.metadata.name, builds.value, observations);
  const creates = fromBuilds.filter((review) => !existing.has(review.metadata.name));
  const claimed = new Set([...existing, ...fromBuilds.map((review) => review.metadata.name)]);
  const nameOf = (entry: ChangeEntry) => reviewName(spec.forge.host, entry.project, entry.number);
  let room =
    MAX_CHANGES - Object.values(changes).filter((entry) => claimed.has(nameOf(entry))).length;

  for (const key of Object.keys(changes).sort()) {
    const entry = changes[key]!;
    const name = reviewName(spec.forge.host, entry.project, entry.number);
    if (claimed.has(name)) {
      const { elsewhere: _, ...mine } = entry;
      changes[key] = { ...mine, review: name };
      continue;
    }
    if (entry.excluded || isStale(repositories[entry.project])) {
      if (entry.elsewhere) overlap.push(key);
      continue;
    }
    const elsewhere = read<J | null>(observations[`${REVIEW_PREFIX}${key}`]);
    if (!elsewhere.ok) {
      if (entry.elsewhere) overlap.push(key);
      else unchecked++;
      continue;
    }
    if (elsewhere.value) {
      changes[key] = { ...entry, review: name, elsewhere: true };
      overlap.push(key);
      continue;
    }
    if (room <= 0) continue;
    const repository = spec.repositories.find((repo) => repo.project === entry.project)!;
    creates.push(listedReview(me.metadata.name, spec, entry, repository));
    claimed.add(name);
    room--;
    changes[key] = { ...entry, review: name };
  }

  const complete = spec.repositories.every((repo) => {
    const status = repositories[repo.project];
    return status?.listedAt != null && !isStale(status);
  });
  const count = Math.max(
    Object.keys(changes).length,
    spec.repositories.reduce((sum, repo) => sum + (repositories[repo.project]?.open ?? 0), 0),
  );
  const waitingBuilds = builds.value.some(
    (build) =>
      !isDeleting(build) && !build.status?.result && declaredChangeRequests(build).length === 0,
  );
  const plan: J = {
    status: {
      phase: "Listing",
      observedGeneration: me.metadata.generation,
      ...(account ? { account } : {}),
      repositories,
      changes: keepAtMost(
        changes,
        Math.max(MAX_CHANGES, Object.values(changes).filter((e) => claimed.has(nameOf(e))).length),
        (entry) => keepRank(entry, claimed.has(nameOf(entry))),
      ),
      headDates: headDates(old, spec, relisted, changes),
      conditions: [
        condition(
          old.conditions,
          "Listed",
          complete,
          complete ? "Complete" : "Incomplete",
          `${count} open changes`,
          now,
        ),
        condition(
          old.conditions,
          "Overlap",
          overlap.length > 0,
          overlap.length ? "OtherSource" : "None",
          overlap.join(", "),
          now,
        ),
        needsAttention(
          old.conditions,
          [
            count > MAX_CHANGES && {
              reason: "TooMany",
              message: `${count} open changes, ${MAX_CHANGES} kept`,
            },
            repeatedRepository(me.spec),
            unreadAccount(account),
            refusedVerb(me),
          ],
          now,
        ),
      ],
    },
    notBefore:
      now +
      (creates.length > MAX_CREATES || unchecked
        ? MORE_TO_CREATE_MS
        : waitingBuilds
          ? BUILD_FOLLOW_MS
          : spec.pollMs),
  };
  if (creates.length) plan.creates = creates.slice(0, MAX_CREATES);
  return plan;
}

function repeatedRepository(spec: J): Trouble | null {
  const repeated = repeatedProjects(spec);
  if (!repeated.length) return null;
  return {
    reason: "InvalidSpec",
    message: `repositories names ${repeated.join(", ")} twice; the first entry is used`,
  };
}

function mergeListings(spec: SourceSpec, old: J, observations: J, moment: Moment) {
  const now = moment.now;
  const projects = new Set(spec.repositories.map((repo) => repo.project));
  const repositories: Record<string, RepositoryStatus> = {};
  const changes: Record<string, ChangeEntry> = {};
  const relisted = new Set<string>();
  for (const [key, entry] of Object.entries<ChangeEntry>(old.changes ?? {})) {
    if (projects.has(entry.project)) changes[key] = entry;
  }
  for (const repository of spec.repositories) {
    const previous: RepositoryStatus = old.repositories?.[repository.project] ?? {};
    const answer = observations[listingId(repository.project)];
    if (!answer) {
      repositories[repository.project] = previous;
      continue;
    }
    const listing = read<{ changes: OpenChange[] }>(answer);
    if (!listing.ok) {
      repositories[repository.project] = { ...previous, unknown: { why: listing.why, at: now } };
      continue;
    }
    repositories[repository.project] = { listedAt: now, open: listing.value.changes.length };
    relisted.add(repository.project);
    for (const key of Object.keys(changes)) {
      if (changes[key]!.project === repository.project) delete changes[key];
    }
    for (const listed of listing.value.changes) {
      const headAt = headAtOf(listed, repository.project, old, observations);
      const change = { ...listed, headAt };
      const excluded = exclusion(change, spec.filters, repository, moment);
      changes[changeKey(repository.project, change.number)] = {
        project: repository.project,
        number: change.number,
        url: change.url,
        head: change.head,
        base: change.base,
        ...(headAt ? { headAt } : {}),
        ...(excluded ? { excluded } : {}),
        ...(old.changes?.[changeKey(repository.project, change.number)]?.elsewhere
          ? { elsewhere: true }
          : {}),
      };
    }
  }
  return { repositories, changes, relisted };
}

function headAtOf(change: OpenChange, project: string, old: J, observations: J): number | null {
  if (change.headAt) return change.headAt;
  const answer = read<{ headAt: number }>(observations[headAtId(project, change.number)]);
  if (answer.ok) return answer.value.headAt;
  return knownHeadAt(old, project, change) ?? null;
}

function buildReviews(source: string, builds: J[], observations: J): J[] {
  return builds
    .filter((build) => !isDeleting(build))
    .flatMap((build) =>
      declaredChangeRequests(build).flatMap((name) => {
        const observed = read(observations[crId(name)]);
        const cr = observed.ok ? observed.value : null;
        const ref = cr?.status?.ref;
        if (!ref) return [];
        const number = Number(ref.id);
        return [
          review(source, reviewName(ref.host, ref.project, number), {
            change: { host: ref.host, project: ref.project, number, url: cr.spec.url },
            workspace: build.spec?.workspace ?? [],
            changeRequest: name,
            build: build.metadata.name,
          }),
        ];
      }),
    );
}

function listedReview(
  source: string,
  spec: SourceSpec,
  entry: ChangeEntry,
  repository: Repository,
): J {
  return review(source, reviewName(spec.forge.host, entry.project, entry.number), {
    change: {
      host: spec.forge.host,
      project: entry.project,
      number: entry.number,
      url: entry.url,
    },
    workspace: [`git+${repository.url}`],
  });
}

function review(source: string, name: string, spec: J): J {
  return {
    apiVersion: "fleet/v1alpha1",
    kind: "Review",
    metadata: { name, labels: { [LABEL_SOURCE]: source } },
    spec: { source, ...spec },
  };
}

function declaredChangeRequests(task: J): string[] {
  return (task.status?.declared ?? [])
    .filter((fact: J) => fact?.kind === "ChangeRequest" && fact.name)
    .map((fact: J) => String(fact.name));
}

function isDue(status: RepositoryStatus | undefined, now: number, pollMs: number): boolean {
  const lastTry = Math.max(status?.listedAt ?? 0, status?.unknown?.at ?? 0);
  return now - lastTry >= pollMs;
}

function isStale(status: RepositoryStatus | undefined): boolean {
  return !!status?.unknown && status.unknown.at >= (status.listedAt ?? 0);
}

function keepAtMost<T>(
  record: Record<string, T>,
  max: number,
  rank: (value: T) => number,
): Record<string, T> {
  const keys = Object.keys(record)
    .sort((a, b) => rank(record[a]!) - rank(record[b]!) || a.localeCompare(b))
    .slice(0, max)
    .sort();
  return Object.fromEntries(keys.map((key) => [key, record[key]!]));
}

function keepRank(entry: ChangeEntry, reviewed: boolean): number {
  if (reviewed) return 0;
  return entry.excluded ? 2 : 1;
}

function headDates(
  old: J,
  spec: SourceSpec,
  relisted: Set<string>,
  changes: Record<string, ChangeEntry>,
): Record<string, HeadDate> {
  const kept = (key: string) =>
    spec.repositories.some(
      (repo) => !relisted.has(repo.project) && key.startsWith(`${repo.project}#`),
    );
  const dates: Record<string, HeadDate> = {};
  for (const [key, dated] of Object.entries<HeadDate>(old.headDates ?? {})) {
    if (kept(key)) dates[key] = dated;
  }
  for (const [key, entry] of Object.entries(changes)) {
    if (entry.headAt) dates[key] = { head: entry.head, at: entry.headAt };
  }
  return keepAtMost(dates, MAX_HEAD_DATES, () => 0);
}

function unreadAccount(account: J | null): Trouble | null {
  if (!account?.unknown) return null;
  return {
    reason: "AccountUnknown",
    message: `the token's login could not be read: ${account.unknown.why}`,
  };
}

const listingId = (project: string) => `list/${project}`;
const crId = (name: string) => `cr/${name}`;
const HEAD_AT_PREFIX = "headAt/";
const REVIEW_PREFIX = "review/";
const headAtId = (project: string, number: number) =>
  `${HEAD_AT_PREFIX}${changeKey(project, number)}`;
