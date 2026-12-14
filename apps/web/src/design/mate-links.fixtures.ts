import type { HqRun, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { HqWork } from "@t3tools/shared/hqWork";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import {
  matePlacement,
  projectApp,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureEnvironment,
  projectFixtureOrg,
  projectFixtureWeb,
  projectWork,
  zeropsProject,
} from "./project-page.fixtures";

/** Lark, the Mate of a made-up plant shop, whose one link is the next release. */
export const MATE_LINKS = { groupId: "shop", mateProjectId: "p-lark", name: "Lark" } as const;

const at = "2026-12-13T09:00:00Z";
const hqRevision = { kind: "hq", incarnation: "mate-links-fixture", revision: 1 } as const;
const MAIN = "a".repeat(40);
const OLDER = "b".repeat(40);
const STAGE = "shop-stage";

const repo = (name: string): RepoListEntry => ({
  role: "project",
  name,
  mainHead: MAIN,
  updatedAt: at,
  usedBytes: 1_000_000,
});

const main = (repo: string, part: string, state: HqRun["state"], commit = MAIN): HqRun => ({
  slot: "main",
  repo,
  part,
  host: part,
  commit,
  address: `https://${part}-1df2-3000.prg1.zerops.app`,
  state,
});

/** A Draft's dev copy: work in progress, which its task's card opens, never the Mate's links. */
const devCopy: HqRun = {
  slot: "dev",
  repo: "app",
  part: "appstage",
  host: "appdev",
  change: 12,
  commit: null,
  address: "https://appdev-1df2-3000.prg1.zerops.app",
  state: "running",
};

/** HQ's Work on the shop: what is live, and what the next release carries. */
const work = (live: string | null, carries: ReadonlyArray<string> | null): HqWork => ({
  phases: { making: [], checked: [], live: null },
  notStarted: [],
  release: {
    candidate: null,
    carries,
    gate: carries === null || carries.length === 0 ? "closed" : "open",
    reason: live === null ? "first-setup" : carries?.length === 0 ? "nothing-new" : null,
    tag: "v0.1.5",
    inFlight: null,
    outside: null,
  },
  live: live === null ? null : { tag: live, at: "2026-12-13T12:21:00Z" },
});
const AHEAD = work("v0.1.4", ["c:23", "c:26", "c:27"]);

/** The shop's Stage, two services on their own addresses. */
const deployed = { id: `${STAGE}-build`, name: MAIN.slice(0, 7), source: "GIT" } as const;
const stageServices = [
  { ...projectFixtureWeb(STAGE), name: "app", activeAppVersion: deployed },
  { ...projectFixtureWeb(STAGE), id: `${STAGE}-api`, name: "api", activeAppVersion: deployed },
];
const stageRoutings = stageServices.map((service, index) => ({
  id: `${service.id}-route`,
  value: {
    projectId: STAGE,
    sslEnabled: true,
    // The platform's own subdomain: it serves once its certificate does.
    isEditable: false,
    domains: [
      {
        domainName: `${service.name}-3847-${String(3000 + index)}.prg1.zerops.app`,
        dnsCheckStatus: "OK",
        sslStatus: "ACTIVE",
      },
    ],
    locations: [{ path: "/", port: 80, serviceStackId: service.id }],
  },
}));

const evidence = (runs: ReadonlyArray<HqRun>, answer: HqWork, stage: boolean): FlowEvidence =>
  projectEvidence({
    apps: [
      projectApp(MATE_LINKS.groupId, "Plant shop", {
        projectIds: [MATE_LINKS.mateProjectId, ...(stage ? [STAGE] : [])],
        environments: stage ? [projectFixtureEnvironment(STAGE, "stage", "Stage")] : [],
      }),
    ],
    placements: [matePlacement(MATE_LINKS.groupId, MATE_LINKS.mateProjectId, MATE_LINKS.name)],
    projects: [
      zeropsProject(MATE_LINKS.mateProjectId, "Lark", ["mate"]),
      ...(stage ? [zeropsProject(STAGE, "Plant shop Stage")] : []),
    ],
    services: stage ? stageServices : [],
    routings: stage ? stageRoutings : [],
    commits: [
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mate-parts`, [
        {
          family: "mateParts",
          id: MATE_LINKS.mateProjectId,
          revision: hqRevision,
          value: { everSignedIn: {}, runs: { at, runs: [devCopy, ...runs] } },
        },
      ]),
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-app-detail:${MATE_LINKS.groupId}`, [
        {
          family: "hqAppDetail",
          id: `${MATE_LINKS.groupId}/repos`,
          revision: hqRevision,
          value: {
            kind: "repos",
            value: [repo("app"), repo("api"), repo("admin"), repo("docs")],
          },
        },
      ]),
      projectWork(MATE_LINKS.groupId, answer),
      // The Stage's own services listing: what its addresses are read from.
      ...(stage
        ? [
            projectFixtureBaseline(
              `zerops:${projectFixtureOrg}:project-services:${STAGE}`,
              stageServices.map((value) => ({
                family: "service",
                id: value.id,
                value,
                revision: { kind: "zerops", version: 1 },
              })),
            ),
          ]
        : []),
    ],
  });

/** What the Mate links page takes beside its evidence. */
export interface MateLinksProps {
  /** The Mate has work under way: its app bar card lists it under its next release. */
  readonly atWork?: true;
}

const fixture = (
  runs: ReadonlyArray<HqRun>,
  answer: HqWork = AHEAD,
  stage = false,
  props: MateLinksProps = {},
): EvidenceFixture<MateLinksProps> => ({
  kind: "evidence",
  props,
  evidence: evidence(runs, answer, stage),
});

const ONE = [main("app", "appstage", "running")];
const THREE = [
  main("app", "appstage", "running"),
  main("api", "apistage", "running"),
  main("admin", "adminstage", "building", OLDER),
];

/** Every service of the shop on main, each running. */
const FOUR = ["app", "api", "admin", "docs"].map((name) => main(name, `${name}stage`, "running"));

export const mateLinksFixtures = {
  "main-running": fixture(ONE),
  "three-parts": fixture(THREE),
  // Main moved on: the preview still serves the older main while it builds the new one.
  "main-building": fixture([main("app", "appstage", "running", OLDER)]),
  "main-failed": fixture([main("app", "appstage", "failed")]),
  same: fixture(ONE, work("v0.1.4", [])),
  first: fixture(FOUR, work(null, null)),
  "first-at-work": fixture(FOUR, work(null, null), false, { atWork: true }),
  stage: fixture(ONE, AHEAD, true),
  "no-main": fixture([], work("v0.1.4", [])),
};
