import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type {
  AppRecipe,
  CanonicalGroupStops,
  GroupEnvironmentRowInput,
  MovedCommits,
  ReleaseGate,
} from "@t3tools/client-runtime/zerops";
import type { HqChange, RepoListEntry } from "@t3tools/shared/hqChanges";
import { Release } from "@t3tools/shared/hqRelease";
import * as Schema from "effect/Schema";
import type {
  HqNavigationAppReleases,
  HqNavigationChange,
  HqPushNavigationJob,
} from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { emptyAccount, linkKeys } from "../model.ts";
import { reduceAccount } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { runningRuntimes } from "./project/projectRelease.ts";
import { gitDeliveryOf } from "../../zerops/gitDelivery.ts";
import { releaseReview } from "../../zerops/reviewVerdict.ts";
import { groupChangesOf, joinProjectFlows, type ReleaseLive } from "./projectFlowJoin.ts";

/** A deployed Zerops environment, addressed by its project. */
type Input = GroupEnvironmentRowInput & { readonly projectId: string };

const stopsOf = (environments: ReadonlyArray<Input> = []): CanonicalGroupStops => {
  const identified = environments.map(({ projectId, ...entry }) => ({
    ...entry,
    id: HqEnvironmentId.make(projectId),
    target: { kind: "zerops" as const, projectId: ProjectId.make(projectId) },
  }));
  return {
    unread: [],
    declarations: identified.map((entry) => ({
      name: entry.environment,
      tier: entry.tier,
      sources: entry.sources,
      id: entry.id,
      target: entry.target,
    })),
    environments: identified,
  };
};

const NOTHING_WITHHELD: ReadonlyMap<string, string> = new Map();

const GROUPS = [
  { groupId: "g1", slug: "harbor" },
  { groupId: "g2", slug: "links" },
];

function join(input: {
  readonly running?: ReadonlyMap<string, ReadonlySet<string>>;
  readonly navigationOffers?:
    | Readonly<
        Record<
          string,
          | (NonNullable<HqNavigationAppReleases["releaseOffer"]> & {
              next?: HqNavigationAppReleases["next"];
            })
          | null
          | undefined
        >
      >
    | undefined;
  readonly review?: boolean;
  readonly stops?: ReadonlyMap<string, CanonicalGroupStops>;
  readonly releases?: ReadonlyMap<string, ReadonlyArray<Release>>;
  readonly repos?: ReadonlyMap<string, ReadonlyArray<RepoListEntry>>;
  readonly recipes?: ReadonlyMap<string, AppRecipe>;
  readonly permissions?: ReadonlyMap<string, ReleaseGate | undefined>;
  readonly live?: ReadonlyMap<string, ReleaseLive>;
  readonly withheld?: ReadonlyMap<string, string>;
  readonly releasesRefused?: ReadonlySet<string>;
}) {
  return joinProjectFlows({
    groups: GROUPS,
    running: input.running,
    navigationOffers: input.navigationOffers ?? {
      g1: {
        head: null,
        suggestion: "v0.1.0",
        gate: { allow: false, reason: "No Production yet." },
        inFlight: null,
        summary: { total: 0, changeCount: 0, atLeast: false },
        releaser: { allow: true },
        fromRoot: false,
        repos: [],
      },
    },
    review: input.review,
    stops: input.stops ?? new Map(),
    releases: input.releases ?? new Map(),
    repos: input.repos ?? new Map(),
    recipes: input.recipes ?? new Map(),
    permissions: input.permissions ?? new Map(),
    rollbackPermissions: new Map(),
    live: input.live ?? new Map(),
    changes: null,
    changesFailure: undefined,
    releasesRefused: input.releasesRefused,
    withheld: input.withheld ?? NOTHING_WITHHELD,
  });
}

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | (entry) => entry.tier === "production" && withheld.has(entry.id), → (entry) => entry.tier === "stage" && withheld.has(entry.id),
it("PJ52: Nothing is offered for release against a production the grant withholds, and the offer says why", () => {
  const MERGED = "2".repeat(40);
  const GROUP_MAIN = "9".repeat(40);
  const production: Input = {
    projectId: "prod-1",
    name: "harbor production",
    tier: "production",
    sources: "release",
    environment: "production",
    keyHeld: true,
    keyInvalid: false,
    services: [{ hostname: "app", appVersionName: `v0.1.0 ${"1".repeat(7)}` }],
  };
  const repos: ReadonlyArray<RepoListEntry> = [
    {
      role: "project" as const,
      name: "appdev",
      mainHead: MERGED,
      updatedAt: "2026-09-24T09:30:00Z",
      main: { branch: "main", head: MERGED, movedAt: null, movedBy: null },
    },
    {
      role: "setup" as const,
      name: "group",
      mainHead: GROUP_MAIN,
      updatedAt: "2026-09-24T09:30:00Z",
      main: { branch: "main", head: GROUP_MAIN, movedAt: null, movedBy: null },
    },
  ];
  const recipe: AppRecipe = {
    tiers: ["stage", "production"],
    stageRepositories: new Map([["app", "appdev"]]),
    productionRepositories: new Map([["app", "appdev"]]),
    productionSetups: new Map([["app", "app"]]),
    declared: new Map([["production", ["app"]]]),
  };
  const compared: MovedCommits = {
    state: "known",
    moved: [
      {
        repository: "appdev",
        services: ["app"],
        commits: [
          {
            sha: MERGED,
            subject: "Quicker gallery",
            authorName: "Juno",
            at: "2026-09-24T09:30:00Z",
            change: null,
          },
        ],
        total: 1,
        truncated: false,
      },
    ],
  };
  const first: Release = {
    tag: "v0.1.0",
    sha: "9".repeat(40),
    entries: [{ service: "app", sha: "1".repeat(40) }],
    by: "u1",
    at: "2026-09-24T09:00:00Z",
    state: "approved",
    reason: null,
    rollbackOf: null,
    effects: [],
    tags: [],
  };
  const release = join({
    review: true,
    navigationOffers: {
      g1: {
        head: GROUP_MAIN,
        suggestion: "v0.1.1",
        inFlight: null,
        next: readyNext,
        gate: { allow: true },
        summary: {
          total: 1,
          changeCount: 1,
          atLeast: false,
        },
        releaser: { allow: true },
        fromRoot: false,
        repos: [],
      },
    },
    stops: new Map([["g1", stopsOf([production])]]),
    releases: new Map([["g1", [first]]]),
    repos: new Map([["g1", repos]]),
    recipes: new Map([["g1", recipe]]),
    permissions: new Map([["g1", { allowed: true }]]),
    live: new Map([["g1", { moved: compared, untold: [], runs: undefined }]]),
    withheld: new Map([["prod-1", "Checking your access to this project…"]]),
  }).get("g1")?.release;
  expect(release?.gate).toEqual({
    allowed: false,
    reason: "Checking your access to this project…",
  });
  expect(release?.entries).toEqual([]);
  expect(release?.contents).toEqual([]);
  expect(release?.runs).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | : !gitTarget && read !== undefined && offer.entries.length === 0 && ownerGate.allowed → : false
it("PJ-EMPTYOFFER: An offer whose production setup names no part to deploy closes the release gate and says so", () => {
  const GROUP_MAIN = "9".repeat(40);
  const production: Input = {
    projectId: "prod-1",
    name: "harbor production",
    tier: "production",
    sources: "release",
    environment: "production",
    keyHeld: true,
    keyInvalid: false,
    services: [{ hostname: "app", appVersionName: `v0.1.0 ${"1".repeat(7)}` }],
  };
  const repos: ReadonlyArray<RepoListEntry> = [
    {
      role: "project" as const,
      name: "appdev",
      mainHead: "2".repeat(40),
      updatedAt: "2026-09-24T09:30:00Z",
      main: { branch: "main", head: "2".repeat(40), movedAt: null, movedBy: null },
    },
    {
      role: "setup" as const,
      name: "group",
      mainHead: GROUP_MAIN,
      updatedAt: "2026-09-24T09:30:00Z",
      main: { branch: "main", head: GROUP_MAIN, movedAt: null, movedBy: null },
    },
  ];
  const databaseOnly: AppRecipe = {
    tiers: ["stage", "production"],
    stageRepositories: new Map(),
    productionRepositories: new Map(),
    productionSetups: new Map(),
    declared: new Map([["production", ["db"]]]),
  };
  const release = join({
    review: true,
    navigationOffers: {
      g1: {
        head: GROUP_MAIN,
        suggestion: "v0.1.1",
        inFlight: null,
        next: readyNext,
        gate: { allow: true },
        summary: {
          total: 1,
          changeCount: 1,
          atLeast: false,
        },
        releaser: { allow: true },
        fromRoot: false,
        repos: [],
      },
    },
    stops: new Map([["g1", stopsOf([production])]]),
    releases: new Map([["g1", []]]),
    repos: new Map([["g1", repos]]),
    recipes: new Map([["g1", databaseOnly]]),
    permissions: new Map([["g1", { allowed: true }]]),
    live: new Map([["g1", { moved: { state: "known", moved: [] }, untold: [], runs: undefined }]]),
  }).get("g1")?.release;
  expect(release?.entries).toEqual([]);
  expect(release?.gate).toEqual({
    allowed: false,
    reason: "Production's setup lists no part to deploy.",
  });
});

const GIT_AT = "2026-10-13T10:00:00Z";
const GIT_SHA = "a".repeat(40);
const GIT_OLD = "b".repeat(40);
const GIT_TARGET = { kind: "git", branch: "production", delivery: "direct" } as const;
const GIT_ATTACHMENT = {
  environmentId: HqEnvironmentId.make("git-prod"),
  createdAt: GIT_AT,
  target: GIT_TARGET,
};
const GIT_REMOTE = {
  url: "https://github.com/acme/app.git",
  repositoryId: "1",
  keptAt: GIT_AT,
  keptBy: "Zerops custodian",
  expiresAt: null,
  invalidSince: null,
  via: "token" as const,
  githubAppId: null,
};
const GIT_REPOS = [
  {
    role: "project" as const,
    name: "API_v2",
    mainHead: GIT_SHA,
    updatedAt: GIT_AT,
    remote: GIT_REMOTE,
    main: { branch: "main", head: GIT_SHA, movedAt: null, movedBy: null },
  },
  {
    role: "project" as const,
    name: "Web-App",
    mainHead: GIT_OLD,
    updatedAt: GIT_AT,
    remote: { ...GIT_REMOTE, url: "https://github.com/acme/web.git" },
    main: { branch: "main", head: GIT_OLD, movedAt: null, movedBy: null },
  },
  {
    role: "setup" as const,
    name: "group",
    mainHead: "9".repeat(40),
    updatedAt: GIT_AT,
    main: { branch: "main", head: "9".repeat(40), movedAt: null, movedBy: null },
  },
  {
    role: "project" as const,
    name: "not-connected",
    mainHead: GIT_SHA,
    updatedAt: GIT_AT,
    remote: null,
    main: { branch: "main", head: GIT_SHA, movedAt: null, movedBy: null },
  },
];
/** HQ's ready review of what the Git offer lists: each repository's head on its remote branch. */
const GIT_READY = GIT_REPOS.slice(0, 2).map((repo) => ({
  repo: repo.name,
  remote: repo.remote!,
  ref: "refs/heads/production",
  before: GIT_OLD,
  sha: repo.mainHead,
  verdict: "ready" as const,
  reason: null,
  checkedAt: GIT_AT,
}));
const GIT_OFFER = {
  head: "9".repeat(40),
  suggestion: "v0.1.1",
  next: readyNext,
  gate: { allow: true },
  inFlight: null,
  summary: { total: 1, changeCount: 1, atLeast: false },
  releaseTarget: GIT_ATTACHMENT,
  releaser: { allow: true },
  fromRoot: false,
  repos: [],
} as const;
const pushed = (repo: string, sha: string): HqPushNavigationJob => ({
  id: repo,
  kind: "push",
  service: repo,
  sha,
  state: "pushed",
  cause: "release",
  ref: "v0.1.0",
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: "releaser",
  at: GIT_AT,
  endedAt: GIT_AT,
  supersededBy: null,
  evidence: {
    confirmed: {
      remote: GIT_REMOTE,
      ref: "refs/heads/production",
      before: null,
      after: sha,
      at: GIT_AT,
      via: "answer",
    },
    nextActor: "none",
    nextAction: "",
  },
});

// witness: packages/client-runtime/src/zerops/release.ts | verdict !== "ready" → verdict === "diverged"
it("PJ53: A release HQ's review refuses says HQ's reason, one HQ gave no answer for says why, and neither is ever offered; breaks: the review says it is checking the remote branch for ever", () => {
  const flow = join({
    navigationOffers: { g1: GIT_OFFER },
    review: true,
    releases: new Map([["g1", []]]),
    repos: new Map([["g1", GIT_REPOS]]),
    permissions: new Map([["g1", { allowed: true }]]),
    live: new Map([
      [
        "g1",
        {
          moved: { state: "known", moved: [] },
          untold: [],
          runs: undefined,
          git: {
            attachment: GIT_ATTACHMENT,
            delivery: gitDeliveryOf(
              {
                id: GIT_ATTACHMENT.environmentId,
                target: GIT_TARGET,
                tier: "production",
                jobs: [pushed("API_v2", GIT_OLD), pushed("Web-App", GIT_OLD)],
              },
              { releases: [], repos: GIT_REPOS },
            ),
            replaceTokenPermission: { allowed: true },
          },
        },
      ],
    ]),
  }).get("g1")!;
  const tag = flow.release.suggestion;
  const why = (reviews: ReadonlyArray<HqGitReleasePreflight> | undefined, failed?: string) => {
    const review = releaseReview({
      tag,
      gate: flow.release.gate,
      permission: flow.release.permission,
      git: gitReleaseReviewed(flow.release.git!, {
        entries: flow.release.entries,
        reviews,
        failed,
      }),
      changes: flow.release.summary?.total ?? 0,
      onStage: undefined,
      services: flow.release.entries.map(({ service }) => service),
      replaces: { kind: "first" },
      outcome: { kind: "offered" },
      now: Date.parse(GIT_AT),
    });
    return [review.verdict.why, review.primary?.label];
  };
  const [first, second] = GIT_READY;
  const pending = "Checking the remote branch…";
  for (const verdict of ["credential", "diverged", "declined", "unknown"] as const)
    expect(why([{ ...first!, verdict, reason: `HQ says ${verdict}.` }, second!])).toEqual([
      `HQ says ${verdict}`,
      undefined,
    ]);
  expect(why([{ ...first!, verdict: "unknown" }, second!])[0]).toBe(
    "Mate couldn't verify this release against the remote branch",
  );
  expect(why(undefined, "Couldn't reach HQ.")).toEqual(["Couldn't reach HQ", undefined]);
  expect(why(undefined)).toEqual([pending, undefined]);
  expect(why([first!])).toEqual([pending, undefined]);
  expect(why(GIT_READY)[1]).toBe(`Release ${tag}`);
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts | !isActiveChange(row.state), → false,
it("PJ94: A change HQ's held detail says merged is listed only as merged, never as open from a navigation row that still lists it", () => {
  const listed: HqNavigationChange = {
    repos: [
      {
        repo: "api",
        hasHead: true,
        pullRequest: { number: 26, url: "https://github.com/acme/api/pull/26", state: "open" },
      },
    ],
    number: 26,
    mateProjectId: "mate",
    title: "Add a health check",
    state: "open",
    updatedAt: "2026-11-19T06:52:00Z",
    standing: { draft: null, change: null },
    may: [],
    asks: false,
    open: null,
  };
  const landed: HqChange = {
    appId: "merge-lab",
    repos: [
      {
        repo: "api",
        head: "a".repeat(40),
        mergedSha: "b".repeat(40),
        landedHead: "a".repeat(40),
        mergeability: "clean",
        behind: false,
      },
    ],
    number: 26,
    mateProjectId: "mate",
    branch: "health-check",
    title: "Add a health check",
    body: "Report whether the application is ready.",
    state: "merged",
    openedAt: "2026-11-19T06:40:00Z",
    mergedAt: "2026-11-19T06:52:40Z",
    closedAt: null,
    updatedAt: "2026-11-19T06:52:40Z",
    comments: 0,
    standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
    may: [],
    asks: false,
    open: null,
  };
  const changes = groupChangesOf(
    { "merge-lab": [listed] },
    new Map([["merge-lab", [landed]]]),
    "https://hq.example",
  ).get("merge-lab");
  expect(changes?.pullRequests).toEqual([]);
  expect(
    changes?.merged.map((pull) => [pull.repos.map(({ repo }) => repo), pull.number, pull.merged]),
  ).toEqual([[["api"], 26, true]]);
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | gitTarget ? { ...release, pushed: true } : release; → release;
it("PJ-GIT-PUSHED: A release that landed in a production kept as a Git repository reads Pushed, as Mate knows only that; breaks: the list says Live of a version nobody has deployed", () => {
  const release: Release = {
    tag: "v0.1.0",
    state: "approved",
    sha: "9".repeat(40),
    by: "releaser",
    at: GIT_AT,
    reason: null,
    effects: [],
    tags: [],
    standing: { word: "live", why: null, at: GIT_AT, parts: [] },
    entries: [{ service: "API_v2", sha: GIT_SHA }],
    rollbackOf: null,
  };
  const words = (offers: Record<string, typeof GIT_OFFER>) =>
    join({ navigationOffers: offers, releases: new Map([["g1", [release]]]) })
      .get("g1")
      ?.releases.map(({ word }) => word);
  expect([words({ g1: GIT_OFFER }), words({})]).toEqual([["Pushed"], ["Went live"]]);
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | .has(group.groupId) === true → .has(group.groupId) === false
it("PJ281: Whether HQ answered the releases is unread, answered or refused; breaks: a read HQ refused waits forever as unread, or an unread one draws as answered with no releases", () => {
  expect(join({}).get("g1")?.releasesRead).toBe("unread");
  expect(join({ releasesRefused: new Set(["g1"]) }).get("g1")?.releasesRead).toBe("refused");
  expect(join({ releases: new Map([["g1", []]]) }).get("g1")?.releasesRead).toBe("answered");
});

// witness: packages/client-runtime/src/zerops/release.ts | release.failure === undefined && → release.failure === null &&
it("PJ-KEPT-RELEASE: A kept record without failure gives no stale act", () => {
  const kept: Release = {
    tag: "v0.3.0",
    state: "approved",
    sha: GIT_SHA,
    by: "releaser",
    at: GIT_AT,
    reason: null,
    effects: [],
    tags: [],
    rollbackOf: null,
    standing: { word: "failed", at: GIT_AT, why: null, parts: [] },
    entries: [{ service: "api", sha: GIT_SHA }],
  };
  const decode = Schema.decodeUnknownSync(Release);
  const read = (...records: Release[]) =>
    join({ releases: new Map([["g1", records.map((record) => decode(record))]]) }).get("g1");
  const flow = read(kept);
  expect(flow?.releases).toMatchObject([
    { tag: kept.tag, word: "Deploy status unknown", rollBack: false, failedEntries: [] },
  ]);
  expect(flow?.releasesRead).toBe("answered");
  const why = "api runs a version put there by hand";
  const live = {
    ...kept,
    tag: "v0.2.0",
    failure: null,
    onItsWay: null,
    standing: {
      word: "live",
      at: GIT_AT,
      why: null,
      parts: [{ service: "api", word: "left_out", why, job: null }],
    },
  };
  expect(read(live)?.releases[0]).toMatchObject({
    failure: null,
    onItsWay: null,
    word: "Went live",
  });
  const moving = {
    ...kept,
    failure: null,
    onItsWay: { since: GIT_AT },
    standing: { ...kept.standing!, word: "rolling" },
  };
  expect(read(moving, live)?.releases[0]?.standing).toBe("rolling");
  expect(read({ ...kept, standing: moving.standing }, live)?.releases[0]?.standing).toBe("rolling");
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | running?.has(service.serviceId) === true → true
it("PJ-WHOLE-RELEASE: One service at another version prevents a whole-release Live", () => {
  const services = ["api", "web"].map((hostname) => {
    const job = {
      id: hostname,
      service: hostname,
      kind: "deploy",
      state: "live",
      cause: "release",
      sha: GIT_SHA,
      ref: "v1.0.0",
      reason: null,
      appVersionId: hostname,
      processId: null,
      requestedBy: null,
      at: GIT_AT,
      endedAt: GIT_AT,
      supersededBy: null,
    } as const;
    return {
      hostname,
      serviceId: hostname,
      repository: "code",
      activeVersionId: hostname,
      appVersionName: "v1.0.0",
      deploy: { latest: job, live: job },
    };
  });
  const made = Schema.decodeUnknownSync(Release)({
    tag: "v1.0.0",
    sha: GIT_SHA,
    state: "approved",
    reason: null,
    rollbackOf: null,
    by: "u",
    at: GIT_AT,
    effects: [],
    became: {
      word: "live",
      label: "Went live",
      line: "v1.0.0 went live.",
      since: GIT_AT,
      seen: null,
      moving: false,
      tone: "success",
    },
    target: "zerops",
    releaseTarget: {
      environmentId: "prod",
      createdAt: GIT_AT,
      target: { kind: "zerops", projectId: "prod" },
    },
    entries: services.map(({ hostname }) => ({ service: hostname, sha: GIT_SHA })),
    tags: [{ repo: "code", sha: GIT_SHA, github: null }],
  });
  const releases = new Map([["g1", [made]]]);
  const stops = new Map([
    [
      "g1",
      stopsOf([
        {
          projectId: "prod",
          tier: "production",
          environment: "production",
          sources: "release",
          name: "production",
          keyHeld: true,
          keyInvalid: false,
          services,
        },
      ]),
    ],
  ]);
  const inventory = (status: "ACTIVE" | "STOPPED") =>
    liveZerops({
      running: [],
      projects: [{ id: "prod" }],
      services: services.map(({ serviceId }) => ({
        projectId: "prod",
        id: serviceId,
        status: serviceId === "api" ? "ACTIVE" : status,
        serviceStackTypeInfo: { serviceStackTypeName: "Node.js", serviceStackTypeCategory: "USER" },
      })),
    }).reduce((state, event) => reduceAccount(state, event).state, emptyAccount);
  const read = (
    state: typeof emptyAccount,
    record = made,
    recipes: ReadonlyMap<string, AppRecipe> = new Map(),
  ) => {
    const ids = runningRuntimes(readsOfState(state), ORG, "prod");
    return join({
      recipes,
      releases: record === made ? releases : new Map([["g1", [record]]]),
      stops,
      running: new Map(ids === undefined ? [] : [["prod", ids]]),
    }).get("g1")!.releases[0]!;
  };
  const full = inventory("ACTIVE");
  const interrupted = reduceAccount(full, {
    kind: "stream",
    key: linkKeys.zerops(ORG),
    now: 1,
    event: { kind: "fault", fault: { outcome: "transient", message: "closed" }, jitter: 0 },
  }).state;
  expect(read(inventory("STOPPED")).word).toBe("Went live");
  expect(read(full).word).toBe("Live");
  const onlyApi: AppRecipe = {
    tiers: ["production"],
    stageRepositories: new Map(),
    productionRepositories: new Map([["api", "code"]]),
    productionSetups: new Map([["api", "api"]]),
    declared: new Map([["production", ["api"]]]),
  };
  expect(read(full, made, new Map([["g1", onlyApi]])).word).toBe("Live");
  expect(read(interrupted).word).toBe("Went live");
  expect(read(interrupted).became?.since).toBe(GIT_AT);
  expect(
    read(full, {
      ...made,
      releaseTarget: { ...made.releaseTarget!, environmentId: HqEnvironmentId.make("old") },
    }).word,
  ).toBe("Went live");
  expect(
    read(full, {
      ...made,
      became: { ...made.became!, word: "future", label: "Checking", line: "Checking the release." },
    }),
  ).toMatchObject({ word: "Checking", line: "Checking the release." });
});

import { gitReleaseReviewed } from "../../zerops/release.ts";
import type { HqGitReleasePreflight } from "@t3tools/shared/hqRelease";
import { readyNext, failedNext, openOffer } from "../../zerops/__fixtures__/nextRelease.ts";

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | summaryRead: next?.summaryRead, → summaryRead: navigation?.summaryRead,
it("PJ-NEXTFLOW: A failed headline keeps the next permitted review", () => {
  const read = (next: HqNavigationAppReleases["next"]) =>
    join({ navigationOffers: { g1: { ...openOffer, next } } }).get("g1")!.release;
  expect(read(failedNext)).toMatchObject({ suggestion: "v1.0.0", gate: { allowed: true } });
  const denied = {
    ...failedNext,
    summaryRead: "pending",
    may: [{ act: "review_release", not: "reading", line: "Reading." }],
  } as const;
  expect(read(denied)).toMatchObject({ gate: { allowed: false }, summaryRead: "pending" });
  expect(read(undefined).gate.allowed).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | declarationsRead: stops !== undefined, → declarationsRead: stops !== undefined && !gitTarget,
it("PJ-GITTOLD: An application whose Production delivers to Git has its environments and its setup read like any other; breaks: its page never offers a Stage, and never says what the Git branch was given", () => {
  // witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | const recipe = input.recipes.get(group.groupId); → const recipe = undefined as AppRecipe | undefined;
  const flow = join({
    navigationOffers: { g1: GIT_OFFER },
    stops: new Map([["g1", stopsOf()]]),
    recipes: new Map([
      [
        "g1",
        {
          head: "9".repeat(40),
          tiers: ["stage"],
          productionRepositories: new Map(),
          productionSetups: new Map(),
          stageRepositories: new Map(),
          declared: true,
        } as unknown as AppRecipe,
      ],
    ]),
  }).get("g1")!;
  expect(flow).toMatchObject({ declarationsRead: true, recipeRead: true, recipeTiers: ["stage"] });
});
