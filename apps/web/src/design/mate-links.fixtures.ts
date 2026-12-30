import { cacheAsk } from "./service-asks.fixtures";
import { automaticChangeRecords } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import type { HqChange, HqRun, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { HqMateStage } from "@t3tools/shared/hqStream";
import type { HqWork, HqWorkRow } from "@t3tools/shared/hqWork";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import { boardTasks } from "./overview.fixtures";
import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureOrg,
  zeropsProject,
} from "./project-page.fixtures";

/** Lark, the Mate of a made-up plant shop, and its main preview. */
export const MATE_LINKS = { groupId: "shop", mateProjectId: "p-lark", name: "Lark" } as const;

const at = "2026-12-13T09:00:00Z";
const hqRevision = { kind: "hq", incarnation: "mate-links-fixture", revision: 1 } as const;
const MAIN = "a".repeat(40);
const OLDER = "b".repeat(40);

/** The shop's parts, front door first. */
const PARTS = ["app", "api", "admin", "docs", "auth", "search", "mail", "billing"] as const;

const repo = (name: string): RepoListEntry => ({
  role: "project",
  name,
  mainHead: MAIN,
  updatedAt: at,
  usedBytes: 1_000_000,
  main: { branch: "main", head: MAIN, movedAt: null, movedBy: null },
});

const main = (repo: string, state: HqRun["state"], commit = MAIN): HqRun => ({
  slot: "main",
  repo,
  part: `${repo}stage`,
  host: `${repo}stage`,
  commit,
  address: `https://${repo}stage-a001-3000.prg1.zerops.app`,
  state,
});

/** A main run whose service has no public address: zcp reports it without one. */
const unaddressed = ({ address: _address, ...run }: HqRun): HqRun => run;

/** A Draft's dev copy: work in progress, which its task's card opens, never the main preview. */
const devCopy: HqRun = {
  slot: "dev",
  repo: "app",
  part: "appstage",
  host: "appdev",
  change: 12,
  commit: null,
  address: "https://appdev-a001-3000.prg1.zerops.app",
  state: "running",
};

/** Lark's open Drafts, as HQ's Work lists them: what its tasks button counts. */
const draft = (change: number, title: string): HqWorkRow => ({
  task: null,
  change,
  title,
  state: "making",
  standing: null,
  ask: null,
  mine: true,
  holder: null,
  mate: MATE_LINKS.mateProjectId,
  conversations: [],
  busy: [],
  failed: [],
  stands: null,
});

const DRAFTS = [
  draft(12, "Show the queue length on the home page"),
  draft(14, "Translate the landing page to Czech"),
  draft(15, "Move the sign-up form above the fold"),
];

/** HQ's Work on the shop: v0.1.4 live, three merged since, and Lark's three open Drafts. */
const WORK: HqWork = {
  phases: {
    making: DRAFTS.map(({ change }) => `c:${String(change)}`),
    checked: [],
    live: null,
  },
  notStarted: [],
  release: {
    candidate: null,
    carries: ["c:23", "c:26", "c:27"],
    gate: "open",
    reason: null,
    tag: "v0.1.5",
    inFlight: null,
    outside: null,
  },
  live: { tag: "v0.1.4", at: "2026-12-13T12:21:00Z" },
};

/** Lark's stage held on an older main, which the reader may update (HQ's `stage`). */
const HELD: HqMateStage = {
  follows: false,
  may: ["update", "follow"],
  repos: [
    { repo: "app", target: OLDER, behind: true },
    { repo: "api", target: OLDER, behind: true },
  ],
};

/** Lark's merged changes: #3 is what its held stage runs, #4 and #5 came after (Behind main · 2). */
const landed = (number: number, mergedAt: string, title: string, sha: string): HqChange => ({
  ...automaticChangeRecords.merged,
  appId: MATE_LINKS.groupId,
  mateProjectId: MATE_LINKS.mateProjectId,
  number,
  title,
  mergedAt,
  repos: ["app", "api"].map((name) => ({
    ...automaticChangeRecords.merged.repos[0]!,
    repo: name,
    mergedSha: sha,
  })),
});
const CHANGES: ReadonlyArray<HqChange> = [
  landed(3, "2026-12-13T08:00:00Z", "Add a cart", OLDER),
  landed(4, "2026-12-13T08:20:00Z", "Show plant care", "c".repeat(40)),
  landed(5, "2026-12-13T08:40:00Z", "Pay by card", MAIN),
];

/** Its repositories kept on GitHub: app's default branch there is press, api's main (HQ's `main.branch`). */
const KEPT: Readonly<Record<string, string>> = { app: "press", api: "main" };
const kept = (name: string): RepoListEntry => ({
  ...repo(name),
  ...(KEPT[name] === undefined
    ? {}
    : {
        mirror: { syncedAt: at, divergedSince: null },
        main: { ...repo(name).main, branch: KEPT[name] },
      }),
});

const evidence = (
  runs: ReadonlyArray<HqRun>,
  stage: HqMateStage | undefined,
  repos: (name: string) => RepoListEntry = repo,
  service?: "asked" | "not_now" | "create" | "viewer",
): FlowEvidence => {
  const placement = matePlacement(MATE_LINKS.groupId, MATE_LINKS.mateProjectId, MATE_LINKS.name);
  return projectEvidence({
    apps: [
      projectApp(MATE_LINKS.groupId, "Plant shop", { projectIds: [MATE_LINKS.mateProjectId] }),
    ],
    placements: [
      stage === undefined
        ? placement
        : {
            ...placement,
            // Navigation names its stage in one word; its repositories are the detail's.
            mate: {
              ...placement.mate,
              ...(service
                ? {
                    serviceAsks: [
                      { ...cacheAsk, answer: service === "viewer" ? ("asked" as const) : service },
                    ],
                    ...(service === "viewer" ? {} : { answersServices: true as const }),
                  }
                : {}),
              stage: {
                follows: stage.follows,
                may: stage.may,
                behind: stage.repos.some(({ behind }) => behind),
              },
            },
          },
    ],
    projects: [zeropsProject(MATE_LINKS.mateProjectId, MATE_LINKS.name, ["mate"])],
    commits: [
      // Its Board as HQ answered it, empty: the tasks button counts its Drafts once it is read.
      boardTasks(MATE_LINKS.groupId, []),
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mate-parts`, [
        {
          family: "mateParts",
          id: MATE_LINKS.mateProjectId,
          revision: hqRevision,
          value: { everSignedIn: {} },
        },
      ]),
      projectFixtureBaseline(
        `hq:${projectFixtureOrg}:hq-mate-detail:${MATE_LINKS.mateProjectId}/${MATE_LINKS.groupId}`,
        [
          {
            family: "hqMateDetail",
            id: MATE_LINKS.mateProjectId,
            revision: hqRevision,
            value: {
              parts: { everSignedIn: {}, runs: { at, runs: [devCopy, ...runs] } },
              inventory: { work: null },
              health: null,
              stage: stage ?? null,
            },
          },
        ],
      ),
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-app-detail:${MATE_LINKS.groupId}`, [
        {
          family: "hqAppDetail",
          id: `${MATE_LINKS.groupId}/repos`,
          revision: hqRevision,
          value: { kind: "repos", value: PARTS.map(repos) },
        },
        {
          family: "hqAppDetail",
          id: `${MATE_LINKS.groupId}/changes`,
          revision: hqRevision,
          value: { kind: "changes", value: stage === undefined ? [] : CHANGES, unread: 0 },
        },
      ]),
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-app-work:${MATE_LINKS.groupId}`, [
        {
          family: "hqAppWork",
          id: `${MATE_LINKS.groupId}/work`,
          revision: hqRevision,
          value: { kind: "summary", value: WORK },
        },
        ...DRAFTS.map((row) => ({
          family: "hqAppWork" as const,
          id: `${MATE_LINKS.groupId}/work:c:${String(row.change)}`,
          revision: hqRevision,
          value: { kind: "row" as const, value: row },
        })),
      ]),
    ],
  });
};

const fixture = (
  runs: ReadonlyArray<HqRun>,
  stage?: HqMateStage,
  repos?: (name: string) => RepoListEntry,
  service?: Parameters<typeof evidence>[3],
): EvidenceFixture<object> => ({
  kind: "evidence",
  props: {},
  evidence: evidence(runs, stage, repos, service),
});

const serviceFixture = (service: Parameters<typeof evidence>[3]) =>
  fixture([main("app", "running", OLDER), main("api", "running", OLDER)], HELD, undefined, service);

export const mateLinksFixtures = {
  open: serviceFixture("asked"),
  declined: serviceFixture("not_now"),
  creating: serviceFixture("create"),
  viewer: serviceFixture("viewer"),
  current: fixture([main("app", "running"), main("api", "running")]),
  // Held on an older main: each part runs it, and Update moves it to main's head.
  behind: fixture([main("app", "running", OLDER), main("api", "running", OLDER)], HELD),
  // Main moved on: app still serves the older main while it builds the new one.
  building: fixture([main("app", "running", OLDER), main("api", "running")]),
  failed: fixture([main("app", "running"), main("api", "failed")]),
  // Nothing merged yet: only a Draft's dev copy runs, which stays its task's.
  none: fixture([]),
  // Its parts run main, but their services have no public address (zcp reports such main runs).
  "no-address": fixture([unaddressed(main("app", "running")), unaddressed(main("api", "running"))]),
  "eight-parts": fixture(PARTS.map((part) => main(part, "running"))),
  // Its code kept on GitHub, where app's default branch is press: it names the branch it calls main.
  github: fixture([main("app", "running"), main("api", "running")], undefined, kept),
  "github-one": fixture([main("app", "running")], undefined, (name) =>
    name === "app" ? kept(name) : repo(name),
  ),
  // Its code kept on GitHub and pushed there, but no part set up yet: the first Draft sets one up.
  "github-no-part": fixture([], undefined, (name) => (name === "app" ? kept(name) : repo(name))),
};
