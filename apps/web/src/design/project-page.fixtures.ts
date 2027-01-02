import type { ServiceStatus } from "@t3tools/client-runtime/zerops/platformStatus";
import {
  ConversationId,
  HqEnvironmentId,
  ProjectId,
  RunId,
  ZeropsUserId,
} from "@t3tools/contracts";
import type { Deployment } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import { sitesDraftLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import type { HqNavigationEnvironment, HqNavigationJob } from "@t3tools/shared/hqStream";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { NavigationConversationRow } from "@t3tools/shared/hqMates";
import type { HqWork } from "@t3tools/shared/hqWork";
import { changeWorkKey } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqAppTask } from "@t3tools/shared/hqIntake";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import { navigationApps, type NavigationApp } from "./navigation-apps.fixtures";

interface ProjectPageProps {
  readonly groupId: string;
}

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];
type App = NavigationApp & { readonly name: string };
type Placement = Extract<Row, { family: "placement" }>["value"] & { readonly projectId: string };
type MatePlacement = Placement & { readonly mate: NonNullable<Placement["mate"]> };
type Project = Extract<Row, { family: "project" }>["value"];
type Service = Extract<Row, { family: "service" }>["value"];
type Routing = Extract<Row, { family: "publicRouting" }>["value"];
export type Birth = Extract<Row, { family: "hqBirth" }>["value"];
type Organization = Extract<Row, { family: "hqOrganization" }>["value"];
type Detail = Extract<Row, { family: "hqAppDetail" }>["value"];
type DetailRecord =
  | Exclude<Detail, { kind: "recipe" }>
  | (Extract<Detail, { kind: "recipe" }> & {
      readonly tier: "stage" | "production";
    });
export const projectFixtureOrg = "studio-fixture";
const hqVersion = { kind: "hq", incarnation: "fixture", revision: 1 } as const;
const zeropsVersion = { kind: "zerops", version: 1 } as const;
const createdAt = "2026-11-25T10:00:00.000Z";
const fixtureOrganization: Organization = {
  build: "fixture",
  viewer: { firstSignedInAt: null, founder: false },
};

export function projectFixtureBaseline(
  scope: Baseline["scope"],
  rows: ReadonlyArray<Row>,
): Baseline {
  return {
    kind: "baseline-commit",
    scope,
    generation: 0,
    via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
    members: rows.map(({ id }) => id),
    rows,
  };
}

export function projectApp(id: string, name: string, facts: Partial<App> = {}): App {
  return {
    id,
    name,
    createdAt,
    contents: { empty: false, deletingProjectIds: [] },
    environments: [],
    changes: [],
    births: [],
    releaseOffer: null,
    ...facts,
  };
}

export function matePlacement(
  appId: string,
  projectId: string,
  name: string,
  person: Placement["person"] = { mine: true, entry: "operates" },
): MatePlacement {
  return {
    projectId,
    appId,
    name,
    kind: "mate",
    mate: { madeBy: null, standupRequestedBy: null, bornAt: createdAt, face: "Fern" },
    person,
  };
}

/** The worker a Mate's project came with and Zerops did not build. */
const workerOf = (projectId: string) => ({
  id: `${projectId}-worker`,
  projectId,
  name: "worker",
  base: "nodejs@22",
  status: "READY_TO_DEPLOY" as const,
});

/** A placed Mate as HQ says it with that worker. */
export function failedWorker(placement: MatePlacement): MatePlacement {
  const { id: serviceId, name } = workerOf(placement.projectId);
  return {
    ...placement,
    mate: {
      ...placement.mate,
      failedServices: [
        { name, serviceId, processId: `${name}-build`, code: "zeropsYamlSetupNotFound" },
      ],
    },
  };
}

/** What that Mate's project runs: its own computer and the worker. */
export const failedMateServices = (projectId: string) => [
  {
    id: `${projectId}-zcp`,
    projectId,
    name: "zcp",
    base: "zcp@1",
    status: "ACTIVE" as const,
    subdomainAccess: true,
    ports: [{ port: 8080, scheme: "http" }],
  },
  workerOf(projectId),
];

/** Its project's own listing of those services. */
export const failedMateListing = (projectId: string) =>
  projectFixtureBaseline(
    `zerops:${projectFixtureOrg}:project-services:${projectId}`,
    failedMateServices(projectId).map((value) => ({
      family: "service",
      id: value.id,
      value,
      revision: { kind: "zerops", version: 1 },
    })),
  );

/**
 * HQ's list of an application's Mates (`mates`), as HQ lists them: each Mate its births make,
 * then each placed Mate no birth holds.
 */
function matesListed(
  appId: string | null,
  births: ReadonlyArray<Birth>,
  placements: ReadonlyArray<Placement>,
): NonNullable<App["mates"]> {
  const placed = placements.filter(
    (placement) =>
      placement.appId === appId &&
      placement.mate != null &&
      placement.kind !== "stage" &&
      placement.kind !== "production",
  );
  const taken = new Set<string>();
  const born = births.map((birth) => {
    const mate = placed.find(
      (placement) => birth.projectId != null && placement.projectId === birth.projectId,
    );
    if (mate !== undefined) taken.add(mate.projectId);
    return {
      key: birth.id,
      projectId: mate?.projectId ?? birth.projectId ?? null,
      birthId: birth.id,
      // HQ's mark, its birth's plan until it has a Mate record.
      automated:
        mate?.mate?.automated === true ||
        (birth.intent as { readonly automated?: boolean } | undefined)?.automated === true,
      coming: true,
      bornAt: createdAt,
    };
  });
  return [
    ...born,
    ...placed
      .filter((placement) => !taken.has(placement.projectId))
      .map((placement) => ({
        key: placement.projectId,
        projectId: placement.projectId,
        automated: placement.mate?.automated === true,
        coming: false,
        bornAt: createdAt,
      })),
  ];
}

export function zeropsProject(
  id: string,
  name: string,
  tagList: ReadonlyArray<string> = [],
): Project {
  return { id, name, clientId: projectFixtureOrg, status: "ACTIVE", tagList };
}

/** HQ's Work of an application with nothing open and nothing to release. */
const NO_OPEN_WORK: HqWork = {
  phases: { making: [], checked: [], live: null },
  notStarted: [],
  release: {
    candidate: null,
    carries: null,
    gate: "closed",
    reason: "nothing-new",
    tag: null,
    inFlight: null,
    outside: null,
  },
  live: null,
};

/**
 * HQ's Work listing `changes`' open ones in the phase each one's own Work says, and `backlog`'s
 * tasks as not started. A change HQ's Work does not list stands in no lane.
 */
export function openWorkOf(
  changes: ReadonlyArray<Pick<HqChange, "number" | "state" | "work">>,
  backlog: ReadonlyArray<Pick<HqAppTask, "id">> = [],
): HqWork {
  const keys = (phase: "making" | "checked") =>
    changes
      .filter(({ state, work }) => state === "open" && work?.state === phase)
      .map(({ number }) => changeWorkKey(number));
  return {
    ...NO_OPEN_WORK,
    phases: { making: keys("making"), checked: keys("checked"), live: null },
    notStarted: backlog.map(({ id }) => `t:${id}`),
  };
}

/** HQ's Work of `appId` (its Board's lanes read it), nothing open unless `work` says. */
export function projectWork(appId: string, work: HqWork = NO_OPEN_WORK): Baseline {
  return projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-app-work:${appId}`, [
    {
      family: "hqAppWork",
      id: `${appId}/work`,
      revision: { kind: "hq", incarnation: "fixture", revision: 1 },
      value: { kind: "summary", value: work },
    },
  ]);
}

/** The account's listed records as HQ and Zerops supply them. An omitted list is still unread. */
export function projectEvidence({
  apps,
  placements = [],
  projects,
  services = [],
  routings = [],
  births = [],
  organization,
  commits = [],
  viewerId = "studio-viewer",
  membershipId = "studio-membership",
  roleCode = "OWNER",
  canCreateProjects = roleCode === "OWNER",
  stopServices,
}: {
  readonly apps?: ReadonlyArray<App>;
  readonly placements?: ReadonlyArray<Placement>;
  readonly projects?: ReadonlyArray<Project>;
  readonly services?: ReadonlyArray<Service>;
  readonly routings?: ReadonlyArray<{ readonly id: string; readonly value: Routing }>;
  readonly births?: ReadonlyArray<Birth>;
  readonly organization?: Organization;
  readonly commits?: ReadonlyArray<Commit>;
  readonly viewerId?: string;
  readonly membershipId?: string;
  readonly roleCode?: string;
  readonly canCreateProjects?: boolean;
  readonly stopServices?: NonNullable<FlowEvidence["atomSeeds"]>["stopServices"];
}): FlowEvidence {
  const orgId = projectFixtureOrg;
  const mateParts = `hq:${orgId}:hq-mate-parts`;
  const scopeOfCommit = (commit: Commit) => ("scope" in commit ? commit.scope : undefined);
  const user = { id: ZeropsUserId.make(viewerId), email: `${viewerId}@example.test` };
  return {
    viewer: {
      user,
      activeOrganization: { id: orgId, name: "Studio", membershipId, roleCode, canCreateProjects },
      status: "signed-in",
      organizationStatus: "selected",
    },
    account: {
      orgId,
      commits: [
        projectFixtureBaseline(`zerops:${orgId}:organization-user:${orgId}`, [
          {
            family: "organizationUser",
            id: orgId,
            value: {
              ...user,
              clientUserList: [
                {
                  id: membershipId,
                  clientId: orgId,
                  status: "ACTIVE",
                  roleCode,
                  canCreateProjects,
                },
              ],
            },
            revision: zeropsVersion,
          },
        ]),
        ...(projects === undefined
          ? []
          : [
              projectFixtureBaseline(
                `zerops:${orgId}:projects`,
                projects.map((value) => ({
                  family: "project",
                  id: value.id,
                  value,
                  revision: zeropsVersion,
                })),
              ),
              projectFixtureBaseline(
                `zerops:${orgId}:services`,
                services.map((value) => ({
                  family: "service",
                  id: value.id,
                  value,
                  revision: zeropsVersion,
                })),
              ),
              projectFixtureBaseline(
                `zerops:${orgId}:routings`,
                routings.map(({ id, value }) => ({
                  family: "publicRouting",
                  id,
                  value,
                  revision: zeropsVersion,
                })),
              ),
            ]),
        ...(apps === undefined
          ? []
          : [
              ...navigationApps(
                orgId,
                apps.map((value) => ({
                  ...value,
                  mates: value.mates ?? matesListed(value.id, value.births ?? [], placements),
                })),
                hqVersion,
              ),
              projectFixtureBaseline(
                `hq:${orgId}:hq-placements`,
                placements.map((value) => ({
                  family: "placement",
                  id: value.projectId,
                  value,
                  revision: hqVersion,
                })),
              ),
              projectFixtureBaseline(
                `hq:${orgId}:hq-births`,
                births.map((value) => ({
                  family: "hqBirth",
                  id: value.id,
                  value,
                  revision: hqVersion,
                })),
              ),
            ]),
        ...(organization === undefined && apps === undefined
          ? []
          : [
              projectFixtureBaseline(`hq:${orgId}:hq-organization`, [
                {
                  family: "hqOrganization",
                  id: orgId,
                  value: {
                    ...(organization ?? fixtureOrganization),
                    // HQ lists the Mates it holds or makes in no application, the reader's own
                    // Chief marked.
                    ungroupedMates:
                      organization?.ungroupedMates ??
                      matesListed(null, births, placements).map((mate) =>
                        placements.some(
                          (placement) =>
                            placement.projectId === mate.projectId &&
                            placement.person?.chief === "mine",
                        )
                          ? { ...mate, chief: true }
                          : mate,
                      ),
                  },
                  revision: hqVersion,
                },
              ]),
            ]),
        // HQ has said what each Mate asks, which is nothing where the state says none.
        ...(apps === undefined || commits.some((commit) => scopeOfCommit(commit) === mateParts)
          ? []
          : [projectFixtureBaseline(mateParts, [])]),
        ...commits,
      ],
    },
    ...(stopServices === undefined ? {} : { atomSeeds: { stopServices } }),
  };
}

export function projectDetail(appId: string, records: ReadonlyArray<DetailRecord>): Baseline {
  return projectFixtureBaseline(
    `hq:${projectFixtureOrg}:hq-app-detail:${appId}`,
    records.map((value) => ({
      family: "hqAppDetail",
      id: `${appId}/${value.kind === "recipe" ? `recipe:${value.tier}` : value.kind}`,
      value,
      revision: hqVersion,
    })),
  );
}

function fixture(
  groupId: string,
  facts: Parameters<typeof projectEvidence>[0],
): EvidenceFixture<ProjectPageProps> {
  return {
    kind: "evidence",
    props: { groupId },
    route: { path: "/group/$groupId/settings", entry: `/group/${groupId}/settings` },
    evidence: projectEvidence(facts),
  };
}

export function projectFixtureEnvironment(
  projectId: string,
  tier: "stage" | "production",
  name: string,
  order = 1,
  jobs: ReadonlyArray<HqNavigationJob> = [],
): HqNavigationEnvironment {
  // HQ mints an environment's id apart from its Zerops project's, as it does live.
  return {
    id: HqEnvironmentId.make(`env-${projectId}`),
    target: { kind: "zerops", projectId: ProjectId.make(projectId) },
    tier,
    name,
    order,
    sources: [tier === "stage" ? "main" : "release"],
    keyHeld: true,
    keyInvalid: false,
    jobs,
    release: null,
    birth: null,
  };
}

const stamp = { ordinal: 1, atMs: Date.parse(createdAt) };
export const knownProjectFixture = <T>(value: T): Shown<T> => ({
  state: "known",
  value,
  asOf: stamp,
  coverage: "complete",
  freshness: { kind: "live" },
});
const commit = "d1f460480b2566d9038b5aaf28bae96581f44567";
const stageVersion = {
  name: undefined,
  branch: "main",
  commit: commit.slice(0, 7),
  sha: commit,
  taggedBy: undefined,
  label: commit.slice(0, 7),
};
const productionVersion = { ...stageVersion, name: "v1.2.0", label: "v1.2.0" };
const running = (version: typeof stageVersion | typeof productionVersion): Shown<Deployment> =>
  knownProjectFixture({ kind: "running", activatedAt: createdAt, version });
const stageRunning = running(stageVersion);
const productionRunning = running(productionVersion);

/** What a Mate's report says of its one conversation: that it is its own, and its row. */
export function mateTalk(talk: {
  readonly projectId: string;
  readonly asked: string | null;
  readonly said: string | null;
  readonly at: string;
  readonly does?: "working" | "question" | "plan" | undefined;
}) {
  const conversationId = ConversationId.make(`${talk.projectId}-main`);
  const run = RunId.make(`${talk.projectId}-turn`);
  const at = Date.parse(talk.at);
  const working = talk.does === "working";
  const row: NavigationConversationRow = {
    conversationId,
    agent: null,
    state: working
      ? { kind: "working", since: at, waitsOnHelpers: false }
      : talk.does === undefined
        ? { kind: "idle" }
        : { kind: "waiting", on: talk.does, words: talk.does === "question" ? talk.said : null },
    activeRunId: working ? run : null,
    latestRun: {
      id: run,
      end: working ? null : { kind: "completed" },
      endedAt: working ? null : at,
    },
    subject: talk.asked,
    snippet: talk.said,
    at,
    askedAt: at,
  };
  return { mainConversation: conversationId, conversations: [row] };
}

export const projectFixtureWeb = (
  projectId: string,
  status: ServiceStatus = "ACTIVE",
): Service => ({
  id: `${projectId}-web`,
  projectId,
  name: "web",
  status,
  base: "nodejs@22",
});

export const stopServices = (projectId: string, deployment: Shown<Deployment>) =>
  ({
    state: "known",
    asOf: stamp,
    coverage: "complete",
    freshness: { kind: "live" },
    services: [{ serviceId: `${projectId}-web`, hostname: "web", deployment }],
  }) as const;

function page(
  id: string,
  name: string,
  {
    stage = stageRunning,
    production = productionRunning,
    mates = ["Wren"],
    automated = [],
    morePlaces = false,
    stageName = `${name} Stage`,
    placements = [],
    births = [],
    facts = {},
    declarationsRead = true,
    routings = [],
    services = [],
    stageJobs = [],
    productionJobs = [],
    detail,
    roleCode,
    commits = [],
  }: {
    readonly stage?: Shown<Deployment> | null;
    readonly production?: Shown<Deployment> | null;
    readonly mates?: ReadonlyArray<string>;
    readonly automated?: ReadonlyArray<string>;
    readonly morePlaces?: boolean;
    readonly stageName?: string;
    readonly placements?: ReadonlyArray<Placement>;
    readonly births?: ReadonlyArray<Birth>;
    readonly facts?: Partial<App>;
    readonly declarationsRead?: boolean;
    readonly routings?: Parameters<typeof projectEvidence>[0]["routings"];
    readonly services?: ReadonlyArray<Service>;
    readonly stageJobs?: ReadonlyArray<HqNavigationJob>;
    readonly productionJobs?: ReadonlyArray<HqNavigationJob>;
    readonly detail?: ReadonlyArray<DetailRecord>;
    readonly roleCode?: string;
    readonly commits?: ReadonlyArray<Commit>;
  } = {},
) {
  const stageId = `${id}-stage`;
  const productionId = `${id}-production`;
  const extraId = `${id}-docs-stage`;
  const mateRows = [
    ...mates.map((mate) => matePlacement(id, `${id}-${mate.toLowerCase()}`, `${name} - ${mate}`)),
    ...automated.map((mate) => {
      const row = matePlacement(id, `${id}-${mate.toLowerCase()}`, `${name} - ${mate}`);
      return { ...row, mate: { ...row.mate, automated: true } };
    }),
  ];
  const projects = [
    ...mateRows.map((row) => zeropsProject(row.projectId, row.name ?? row.projectId, ["mate"])),
    ...placements.map((row) => zeropsProject(row.projectId, row.name ?? row.projectId)),
    ...(stage === null ? [] : [zeropsProject(stageId, stageName)]),
    ...(production === null ? [] : [zeropsProject(productionId, `${name} Production`)]),
    ...(morePlaces ? [zeropsProject(extraId, `${name} Docs Stage`)] : []),
  ];
  const app = projectApp(id, name, {
    projectIds: projects.map(({ id }) => id),
    births,
    environments: [
      ...(stage === null
        ? []
        : [projectFixtureEnvironment(stageId, "stage", "Stage", 1, stageJobs)]),
      ...(morePlaces ? [projectFixtureEnvironment(extraId, "stage", "Docs Stage", 2)] : []),
      ...(production === null
        ? []
        : [projectFixtureEnvironment(productionId, "production", "Production", 1, productionJobs)]),
    ],
    ...facts,
  });
  const { environments: _declared, ...undeclared } = app;
  return fixture(id, {
    apps: [declarationsRead ? app : undeclared],
    placements: [...mateRows, ...placements],
    projects,
    routings,
    services,
    commits: [...(detail === undefined ? [] : [projectDetail(id, detail)]), ...commits],
    ...(roleCode === undefined ? {} : { roleCode }),
    stopServices: {
      ...(stage === null ? {} : { [stageId]: stopServices(stageId, stage) }),
      ...(production === null ? {} : { [productionId]: stopServices(productionId, production) }),
      ...(morePlaces ? { [extraId]: stopServices(extraId, stageRunning) } : {}),
    },
  });
}

const repos = {
  kind: "repos",
  value: [
    {
      role: "project",
      name: "api",
      mainHead: null,
      updatedAt: createdAt,
      remote: null,
      main: { branch: "main", head: null, movedAt: null, movedBy: null },
    },
    {
      role: "project",
      name: "site",
      mainHead: commit,
      updatedAt: createdAt,
      remote: null,
      main: { branch: "main", head: commit, movedAt: null, movedBy: null },
    },
  ],
} as const satisfies DetailRecord;
const publicAddresses = ["tea-stage", "tea-production", "tea-docs-stage"].map((projectId) => ({
  id: `${projectId}-route`,
  value: {
    projectId,
    sslEnabled: true,
    isEditable: true,
    domains: [
      { domainName: `${projectId}.example.test`, dnsCheckStatus: "OK", sslStatus: "ACTIVE" },
    ],
    locations: [{ path: "/", port: 80, serviceStackId: `${projectId}-web` }],
  },
}));

const stageMerge = {
  kind: "changes",
  value: [
    {
      ...sitesDraftLiterals.change,
      title: "Show notes by tag",
      state: "merged",
      standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
      repos: sitesDraftLiterals.change.repos.map((entry) => ({ ...entry, mergedSha: commit })),
      mergedAt: new Date(2026, 11, 1, 14, 2).toISOString(),
    },
  ],
  unread: 0,
} satisfies DetailRecord;

/** The shared example with addresses on Production and two stages. */
export const projectPageFixtures = {
  "once-full": page("tea", "Tea", {
    morePlaces: true,
    stageName: "Stage",
    routings: publicAddresses,
    services: publicAddresses.map(({ value }) => projectFixtureWeb(value.projectId)),
    detail: [repos, stageMerge],
  }),
};
