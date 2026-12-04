import {
  EnvironmentId,
  HqEnvironmentId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ZeropsUserId,
  type ServerConfig,
  type ServerProvider,
} from "@t3tools/contracts";
import type { Deployment } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import {
  mateLineLiterals,
  overviewStandingLiterals,
  sitesDraftLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import {
  draftModeLiterals,
  newWorkStartLiteral,
} from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import type { HqNavigationEnvironment, HqNavigationJob } from "@t3tools/shared/hqStream";
import type { AgentSettingsTarget } from "~/components/settings/agentSettingsLocation";
import type { ProjectSettingsSection } from "~/components/zerops/project/projectSettings.logic";

import {
  fixtureMateAgentAuth,
  fixtureMateAgentSettings,
  fixtureRelayEnvironment,
  type EvidenceFixture,
  type FlowEvidence,
} from "./mount";
import type states from "./project-page.states";
import { NOW } from "./time.fixtures";

export interface ProjectPageProps {
  readonly groupId: string;
  readonly section?: ProjectSettingsSection;
  readonly place?: string;
  readonly mate?: string;
  readonly agentSettings?: AgentSettingsTarget;
  readonly standaloneAgentEnvironment?: EnvironmentId;
}

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type UsageReport = NonNullable<FlowEvidence["account"]>["usageReport"];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = Baseline["rows"][number];
type App = Extract<Row, { family: "hqApp" }>["value"] & {
  readonly id: string;
  readonly name: string;
};
type Placement = Extract<Row, { family: "placement" }>["value"] & { readonly projectId: string };
type MatePlacement = Placement & { readonly mate: NonNullable<Placement["mate"]> };
type Project = Extract<Row, { family: "project" }>["value"];
type Service = Extract<Row, { family: "service" }>["value"];
type Routing = Extract<Row, { family: "publicRouting" }>["value"];
type Birth = Extract<Row, { family: "hqBirth" }>["value"];
type Organization = Extract<Row, { family: "hqOrganization" }>["value"];
type Detail = Extract<Row, { family: "hqAppDetail" }>["value"];
type DetailRecord =
  | Exclude<Detail, { kind: "recipe" }>
  | (Extract<Detail, { kind: "recipe" }> & {
      readonly tier: "stage" | "production" | "mate";
    });
type Environment = NonNullable<App["environments"]>[number];

export const projectFixtureOrg = "studio-fixture";
const hqVersion = { kind: "hq", incarnation: "fixture", revision: 1 } as const;
const zeropsVersion = { kind: "zerops", version: 1 } as const;
const createdAt = "2026-11-25T10:00:00.000Z";

function baseline(scope: Baseline["scope"], rows: ReadonlyArray<Row>): Baseline {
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

export function zeropsProject(
  id: string,
  name: string,
  tagList: ReadonlyArray<string> = [],
): Project {
  return { id, name, clientId: projectFixtureOrg, status: "ACTIVE", tagList };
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
  usageReport,
  commits = [],
  arriving,
  viewerId = "studio-viewer",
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
  readonly usageReport?: UsageReport;
  readonly commits?: ReadonlyArray<Commit>;
  readonly arriving?: ReadonlyArray<Commit> | undefined;
  readonly viewerId?: string;
  readonly roleCode?: string;
  readonly canCreateProjects?: boolean;
  readonly stopServices?: NonNullable<FlowEvidence["atomSeeds"]>["stopServices"];
}): FlowEvidence {
  const orgId = projectFixtureOrg;
  const user = { id: ZeropsUserId.make(viewerId), email: `${viewerId}@example.test` };
  const membershipId = "studio-membership";
  return {
    viewer: {
      user,
      activeOrganization: { id: orgId, name: "Studio", membershipId, roleCode, canCreateProjects },
      status: "signed-in",
      organizationStatus: "selected",
    },
    account: {
      orgId,
      ...(arriving === undefined ? {} : { arriving }),
      ...(usageReport === undefined ? {} : { usageReport }),
      commits: [
        baseline(`zerops:${orgId}:organization-user:${orgId}`, [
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
              baseline(
                `zerops:${orgId}:projects`,
                projects.map((value) => ({
                  family: "project",
                  id: value.id,
                  value,
                  revision: zeropsVersion,
                })),
              ),
              baseline(
                `zerops:${orgId}:services`,
                services.map((value) => ({
                  family: "service",
                  id: value.id,
                  value,
                  revision: zeropsVersion,
                })),
              ),
              baseline(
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
              baseline(
                `hq:${orgId}:hq-apps`,
                apps.map((value) => ({
                  family: "hqApp",
                  id: value.id,
                  value,
                  revision: hqVersion,
                })),
              ),
              baseline(
                `hq:${orgId}:hq-placements`,
                placements.map((value) => ({
                  family: "placement",
                  id: value.projectId,
                  value,
                  revision: hqVersion,
                })),
              ),
              baseline(
                `hq:${orgId}:hq-births`,
                births.map((value) => ({
                  family: "hqBirth",
                  id: value.id,
                  value,
                  revision: hqVersion,
                })),
              ),
            ]),
        ...(organization === undefined
          ? []
          : [
              baseline(`hq:${orgId}:hq-organization`, [
                {
                  family: "hqOrganization",
                  id: orgId,
                  value: organization,
                  revision: hqVersion,
                },
              ]),
            ]),
        ...commits,
      ],
    },
    ...(stopServices === undefined ? {} : { atomSeeds: { stopServices } }),
  };
}

export function projectDetail(appId: string, records: ReadonlyArray<DetailRecord>): Baseline {
  return baseline(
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
  return openSettings(
    {
      kind: "evidence",
      props: { groupId },
      evidence: projectEvidence(facts),
    },
    "places",
  );
}

function openSettings(
  fixture: EvidenceFixture<ProjectPageProps>,
  section?: ProjectSettingsSection,
  target: Pick<ProjectPageProps, "place" | "mate" | "agentSettings"> = {},
): EvidenceFixture<ProjectPageProps> {
  const { groupId } = fixture.props;
  const { agentSettings, ...item } = target;
  const search =
    section === undefined
      ? ""
      : `?${new URLSearchParams({
          setup: section,
          ...item,
          ...(agentSettings === undefined ? {} : { agents: agentSettings.agents }),
          ...(agentSettings?.instanceId === undefined
            ? {}
            : { instanceId: agentSettings.instanceId }),
        })}`;
  return {
    ...fixture,
    props: { groupId, ...(section === undefined ? {} : { section }), ...target },
    route: { path: "/group/$groupId/flow", entry: `/group/${groupId}/flow${search}` },
  };
}

function environment(
  projectId: string,
  tier: "stage" | "production",
  name: string,
  order = 1,
  jobs: ReadonlyArray<HqNavigationJob> = [],
): HqNavigationEnvironment {
  return {
    id: HqEnvironmentId.make(projectId),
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
const known = <T>(value: T): Shown<T> => ({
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
  known({ kind: "running", activatedAt: createdAt, version });
const failedBuild = { processId: "web-build", reason: "The build command exited with code 1." };
const stageRunning = running(stageVersion);
const productionRunning = running(productionVersion);
const empty = known<Deployment>({ kind: "none" });
const deploying = known<Deployment>({ kind: "deploying", version: stageVersion, previous: null });
const failed = known<Deployment>({ kind: "none", failedBuild });
const checking = { state: "reading", sinceMs: stamp.atMs, attempt: 1 } as const;
const stale: Shown<Deployment> = {
  state: "known",
  value: { kind: "running", activatedAt: createdAt, version: stageVersion },
  asOf: stamp,
  coverage: "complete",
  freshness: { kind: "stale", sinceMs: stamp.atMs, reason: { kind: "invalidated" } },
};
const refused: Shown<Deployment> = {
  state: "withheld",
  reason: "access-denied",
  cause: null,
};
const releaseOffer = {
  head: commit,
  suggestion: "v1.2.1",
  summary: {
    subjects: ["Tidy the landing page"],
    changeCount: 1,
    total: 1,
    more: 0,
    atLeast: false,
  },
  gate: { allow: true },
  inFlight: null,
} as const;

const webService = (projectId: string, status = "ACTIVE"): Service => ({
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
    placements = [],
    births = [],
    facts = {},
    declarationsRead = true,
    routings = [],
    services = [],
    stageJobs = [],
    productionJobs = [],
    detail,
    organization,
    usageReport,
    roleCode,
    arriving,
    commits = [],
  }: {
    readonly stage?: Shown<Deployment> | null;
    readonly production?: Shown<Deployment> | null;
    readonly mates?: ReadonlyArray<string>;
    readonly automated?: ReadonlyArray<string>;
    readonly morePlaces?: boolean;
    readonly placements?: ReadonlyArray<Placement>;
    readonly births?: ReadonlyArray<Birth>;
    readonly facts?: Partial<App>;
    readonly declarationsRead?: boolean;
    readonly routings?: Parameters<typeof projectEvidence>[0]["routings"];
    readonly services?: ReadonlyArray<Service>;
    readonly stageJobs?: ReadonlyArray<HqNavigationJob>;
    readonly productionJobs?: ReadonlyArray<HqNavigationJob>;
    readonly detail?: ReadonlyArray<DetailRecord>;
    readonly organization?: Organization;
    readonly usageReport?: UsageReport;
    readonly roleCode?: string;
    readonly commits?: ReadonlyArray<Commit>;
    readonly arriving?: ReadonlyArray<Commit>;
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
    ...(stage === null ? [] : [zeropsProject(stageId, `${name} Stage`)]),
    ...(production === null ? [] : [zeropsProject(productionId, `${name} Production`)]),
    ...(morePlaces ? [zeropsProject(extraId, `${name} Docs Stage`)] : []),
  ];
  const app = projectApp(id, name, {
    projectIds: projects.map(({ id }) => id),
    births,
    environments: [
      ...(stage === null ? [] : [environment(stageId, "stage", "Stage", 1, stageJobs)]),
      ...(morePlaces ? [environment(extraId, "stage", "Docs Stage", 2)] : []),
      ...(production === null
        ? []
        : [environment(productionId, "production", "Production", 1, productionJobs)]),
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
    arriving,
    commits: [...(detail === undefined ? [] : [projectDetail(id, detail)]), ...commits],
    ...(organization === undefined ? {} : { organization }),
    ...(usageReport === undefined ? {} : { usageReport }),
    ...(roleCode === undefined ? {} : { roleCode }),
    stopServices: {
      ...(stage === null ? {} : { [stageId]: stopServices(stageId, stage) }),
      ...(production === null ? {} : { [productionId]: stopServices(productionId, production) }),
      ...(morePlaces ? { [extraId]: stopServices(extraId, stageRunning) } : {}),
    },
  });
}

/**
 * These Mates' containers answer: each card reads its line as its menu row does, where a Mate
 * with no answering container says only that.
 */
export function withConnectedMates<P extends object>(
  fixture: EvidenceFixture<P>,
  mates: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly appId: string;
    readonly appName: string;
  }>,
): EvidenceFixture<P> {
  const rows = mates.map(({ id, name, appId, appName }) => ({
    environmentId: EnvironmentId.make(`env-${id}`),
    project: {
      ...zeropsProject(id, `${appName} - ${name}`, ["mate"]),
      hq: { appId, appName, kind: "mate" as const, mate: { face: "" } },
    },
  }));
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      atomSeeds: {
        ...fixture.evidence.atomSeeds,
        mates: new Map(
          rows.map(({ environmentId, project }) => [
            environmentId,
            {
              name: project.name,
              projectId: project.id,
              tint: "sky",
              shape: "gem",
              project: undefined,
              projectUrl: `https://app.example.test/project/${project.id}`,
              connected: true,
            },
          ]),
        ),
        candidates: {
          state: "known",
          asOf: { ordinal: 1, atMs: 0 },
          coverage: "complete",
          freshness: { kind: "live" },
          value: rows.map(({ environmentId, project }) => ({
            key: project.id,
            project,
            group: "connected",
            environmentId,
            presence: "known",
            service: { id: "zcp", name: "zcp", status: "ACTIVE" },
          })),
        },
      },
    },
  };
}

/** Every Mate of `mateLineLiterals` on one application's page, each in its own standing. */
const mateLinesPage = (commits: ReadonlyArray<Commit> = []) => {
  const mates = mateLineLiterals
    .flatMap((item) => item.mates)
    .map((mate) => ({ ...mate, id: `tea-${mate.name.toLowerCase()}` }));
  let number = 0;
  const changes = mates.flatMap((mate) =>
    mate.changes.map((change) => {
      number += 1;
      return { ...change, number, mateProjectId: mate.id };
    }),
  );
  return openSettings(
    withConnectedMates(
      page("tea", "Tea", { mates: mates.map(({ name }) => name), facts: { changes }, commits }),
      mates.map((mate) => ({ ...mate, appId: "tea", appName: "Tea" })),
    ),
    "mates",
  );
};

const teaPage = page("tea", "Tea");

type VaultVariable = Extract<Row, { family: "projectVariables" }>["value"]["rows"][number];

const variable = (key: string, value: string | null, sensitive = false): VaultVariable => ({
  id: key,
  key,
  type: "USER",
  editable: true,
  sensitive,
  value,
  created: null,
  lastUpdate: null,
});

function vaultAnswers(
  projectId: string,
  rows: ReadonlyArray<VaultVariable>,
  serviceRows: ReadonlyArray<Row> = [],
): ReadonlyArray<Baseline> {
  return [
    baseline(`zerops:${projectFixtureOrg}:project-variables:${projectId}`, [
      {
        family: "projectVariables",
        id: projectId,
        value: { rows, complete: true },
        revision: zeropsVersion,
      },
    ]),
    baseline(`zerops:${projectFixtureOrg}:variables:${projectId}`, serviceRows),
  ];
}

const vaultReads = [
  ...vaultAnswers(
    "tea-production",
    [variable("PUBLIC_LABEL", "Loose leaf"), variable("API_URL", "")],
    [
      {
        family: "serviceVariable",
        id: "production-secret",
        value: { ...variable("PAYMENT_SECRET", null, true), serviceId: "tea-production-web" },
        revision: zeropsVersion,
      },
    ],
  ),
  ...vaultAnswers("tea-stage", []),
  ...vaultAnswers("tea-wren", [variable("LOCALE", "en")]),
];

function teaVaults(arrive: boolean): EvidenceFixture<ProjectPageProps> {
  const routings = publicAddresses.slice(0, 2);
  return openSettings(
    page("tea", "Tea", {
      services: [
        {
          ...webService("tea-production"),
          serviceStackTypeInfo: { serviceStackTypeCategory: "USER" },
        },
        webService("tea-stage"),
      ],
      routings,
      commits: arrive ? [portRoutingsRead] : [portRoutingsRead, ...vaultReads],
      arriving: arrive ? vaultReads : [dnsWaiting(routings)],
    }),
    arrive ? "vault" : undefined,
  );
}

const mergingRoster = baseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
  {
    family: "organizationMembers",
    id: projectFixtureOrg,
    revision: zeropsVersion,
    value: [
      { id: "studio-viewer", name: "Mira Osei", roleCode: "OWNER" },
      { id: "ada", name: "Ada Keller", roleCode: "BASIC_USER" },
      { id: "sam", name: "Sam Rivers", roleCode: "BASIC_USER" },
    ].map(({ id, name, roleCode }) => ({
      id: `member-${id}`,
      userId: id,
      status: "ACTIVE",
      roleCode,
      user: { id, fullName: name },
    })),
  },
]);

const heldMate = matePlacement("tea", "tea-dove", "Tea - Dove");
const heldMatePage = fixture("tea", {
  apps: [projectApp("tea", "Tea", { projectIds: [heldMate.projectId] })],
  placements: [
    {
      ...heldMate,
      operation: {
        id: "move-dove",
        kind: "project_move",
        phase: "rename_requested",
        acceptedAt: createdAt,
        at: createdAt,
        failure: { step: "rename_project", code: "token_expired", at: createdAt, origin: "hq" },
        continueBy: "studio-viewer",
        offers: ["continue", "end"],
      },
    },
  ],
  projects: [zeropsProject(heldMate.projectId, "Tea - Dove", ["mate"])],
  services: [
    {
      id: "dove-zcp",
      projectId: heldMate.projectId,
      name: "zcp",
      status: "STOPPED",
      base: "zcp@1",
    },
  ],
  commits: [projectDetail("tea", [{ kind: "recipe", tier: "mate", value: { state: "absent" } }])],
});
const roster = [
  "Wren",
  "Finch",
  "Lark",
  "Jay",
  "Kite",
  "Junco",
  "Robin",
  "Swift",
  "Tern",
  "Dove",
  "Pipit",
  "Rook",
];
const outsideId = "postcards";
const address = "https://postcards.example.test/";
const outsideEnvironment = (value: string | null): Environment => ({
  id: HqEnvironmentId.make("outside-production"),
  tier: "production",
  name: "Production",
  target: { kind: "outside", address: value, setBy: "studio-viewer", setAt: createdAt },
});
const outsidePage = (
  value: string | null | undefined,
  commits: ReadonlyArray<Commit> = [],
  roleCode = "OWNER",
) =>
  page(outsideId, "Postcards", {
    stage: stageRunning,
    production: null,
    facts: {
      environments: [
        environment(`${outsideId}-stage`, "stage", "Stage"),
        ...(value === undefined ? [] : [outsideEnvironment(value)]),
      ],
    },
    commits,
    roleCode,
  });
const requestId = `outside-production/${projectFixtureOrg}/${outsideId}/1`;
const outsidePress = (out: { readonly address: string } | null): Commit => ({
  kind: "operation-recorded",
  requestId,
  intent: {
    kind: "set-outside-production",
    orgId: projectFixtureOrg,
    appId: outsideId,
    outside: out,
  },
});
const refusedOutside: Commit = {
  kind: "operation-unsent",
  requestId,
  reason: "HQ refused the new address.",
};
const birth = (id: string, projectName: string, role: "dev" | "stage"): Birth => ({
  id,
  face: "Fern",
  projectId: null,
  startedAt: createdAt,
  operation: { kind: "birth", phase: "accepted", at: createdAt, acceptedAt: createdAt },
  state: "running",
  offers: [],
  intent: {
    projectName,
    recipe: { kind: "none" },
    agents: ["codex"],
    standUp: true,
    automated: false,
    placement: { name: projectName, role, chief: false },
    location: null,
    userRoles: [],
  },
});
const heldStage = {
  projectId: "brew-unfinished-stage",
  appId: "brew",
  name: "Brew Stage",
  kind: "stage",
  person: { mine: false, entry: "operates" },
} as const satisfies Placement;
const stageRecipe = {
  kind: "recipe",
  tier: "stage",
  value: { state: "absent" },
} as const satisfies DetailRecord;
const readRefused: Commit = {
  kind: "stream",
  key: `hq:${projectFixtureOrg}:hq-app-detail:tea`,
  now: stamp.atMs,
  event: {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "authoritative-denial", message: "HQ refused the project detail." },
  },
};
function deployJob(
  state: "building" | "failed",
  cause: "merge" | "release",
  ref: string,
): HqNavigationJob {
  return {
    id: `${cause}-web`,
    kind: "deploy",
    service: "web",
    sha: commit,
    state,
    cause,
    ref,
    reason: state === "failed" ? failedBuild.reason : null,
    appVersionId: "web-version",
    processId: failedBuild.processId,
    requestedBy: null,
    at: createdAt,
    endedAt: state === "failed" ? createdAt : null,
    supersededBy: null,
  };
}
const buildingOnStage = deployJob("building", "merge", commit);
const failedOnProduction = deployJob("failed", "release", "v1.2.1");
const brokenRelease = {
  kind: "releases",
  value: [
    {
      tag: "v1.2.1",
      sha: commit,
      entries: [],
      by: "studio-viewer",
      at: createdAt,
      state: "refused",
      reason: "The production deploy could not start.",
      rollbackOf: null,
    },
  ],
} as const satisfies DetailRecord;

const repos = {
  kind: "repos",
  value: [
    { name: "api", mainHead: null, updatedAt: createdAt, remote: null },
    { name: "site", mainHead: commit, updatedAt: createdAt, remote: null },
  ],
} as const satisfies DetailRecord;
const mirroredRepo = {
  name: "site",
  mainHead: commit,
  updatedAt: createdAt,
  remote: {
    url: "https://github.com/example/tea-site.git",
    repositoryId: "1",
    keptAt: createdAt,
    keptBy: "studio-viewer",
    expiresAt: null,
    invalidSince: null,
    via: "token",
    githubAppId: null,
  },
  mirror: { syncedAt: createdAt, divergedSince: null },
} as const satisfies Extract<Detail, { kind: "repos" }>["value"][number];
const codePage = (repo: Extract<Detail, { kind: "repos" }>["value"][number]) =>
  openSettings(page("tea", "Tea", { detail: [{ kind: "repos", value: [repo] }] }), "code");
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
const portRoutingsRead = baseline(`zerops:${projectFixtureOrg}:portRoutings`, []);

function dnsWaiting(routings: typeof publicAddresses) {
  return baseline(
    `zerops:${projectFixtureOrg}:routings`,
    routings.map(({ id, value }) => ({
      family: "publicRouting",
      id,
      revision: { kind: "zerops", version: 2 },
      value:
        value.projectId === "tea-production"
          ? {
              ...value,
              domains: value.domains.map((domain) => ({ ...domain, dnsCheckStatus: "FAILED" })),
            }
          : value,
    })),
  );
}

const teaPlaces = (waitingForDns = false) =>
  page("tea", "Tea", {
    morePlaces: true,
    routings: publicAddresses,
    services: publicAddresses.map(({ value }) => webService(value.projectId)),
    commits: [portRoutingsRead],
    ...(waitingForDns ? { arriving: [dnsWaiting(publicAddresses)] } : {}),
    detail: [repos, stageMerge],
  });

const today = new Date(NOW).toLocaleDateString("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const projectCompute = baseline(`zerops:${projectFixtureOrg}:project-spend`, [
  {
    family: "projectSpend",
    id: projectFixtureOrg,
    value: {
      firstDay: "2026-10-30",
      lastDay: today,
      byProject: { "tea-production": { [today]: 3.2 }, "tea-stage": { [today]: 0.9 } },
      outsideProjects: {},
      complete: true,
    },
    revision: zeropsVersion,
  },
]);
const totals = {
  tokens: "170",
  uncachedInput: "150",
  cachedInput: "0",
  cacheCreation: "0",
  output: "20",
  reasoning: "0",
  records: "1",
  unknownComponents: "0",
};
const projectTokens: UsageReport = {
  generation: { accounting: "1", access: "0".repeat(64), pricing: "design" },
  exactSince: `${today}T00:00:00Z`,
  basis: "recorded-provider-usage-current-owner-and-app",
  state: "complete",
  coverage: [],
  coverageMore: false,
  totals,
  nativeCosts: {},
  pricing: {
    basis: "automatic-api-equivalent-estimate",
    revision: "design",
    costUsdNanos: "1500000000",
    pricedModelEntries: "1",
    unpricedModelEntries: "0",
  },
  groups: [{ key: today, period: today, totals, costUsdNanos: "1500000000" }],
  groupsMore: false,
  detail: [],
  next: null,
};

const stageMerge = {
  kind: "changes",
  value: [
    {
      ...sitesDraftLiterals.change,
      title: "Show notes by tag",
      state: "merged",
      standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
      mergedSha: commit,
      mergedAt: new Date(2026, 11, 1, 14, 2).toISOString(),
    },
  ],
} satisfies DetailRecord;

const waitingForDns = teaPlaces(true);

const wrenEnvironment = EnvironmentId.make("env-tea-wren");
const claudeInstance = ProviderInstanceId.make("claudeAgent");
export const wrenClaudeProvider: ServerProvider = {
  instanceId: claudeInstance,
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: true,
  version: "2.1.1",
  auth: { status: "authenticated" },
  status: "ready",
  checkedAt: createdAt,
  models: [],
  slashCommands: [],
  skills: [],
};
const wrenConfig: Omit<ServerConfig, "settings"> = {
  environment: {
    environmentId: wrenEnvironment,
    label: "Wren",
    platform: { os: "linux", arch: "x64" },
    serverVersion: "0.16.0",
    capabilities: { repositoryIdentity: false, agentSignOut: true, mateLogins: true },
  },
  auth: {
    policy: "remote-reachable",
    bootstrapMethods: ["ticket"],
    sessionMethods: [],
    sessionCookieName: "mate_session",
  },
  cwd: "/workspace",
  keybindingsConfigPath: "/workspace/keybindings.json",
  keybindings: [],
  issues: [],
  providers: [wrenClaudeProvider],
  availableEditors: [],
  observability: {
    logsDirectoryPath: "/workspace/logs",
    localTracingEnabled: false,
    otlpTracesEnabled: false,
    otlpMetricsEnabled: false,
    otlpLogsEnabled: false,
  },
};
const wrenAuth = fixtureMateAgentAuth(wrenEnvironment, {
  available: true,
  agents: [
    {
      agentId: "claude-code",
      credPresent: true,
      flagOAuth: true,
      flagToken: false,
      state: "authorized",
      providerAuth: "unknown",
      authorizedBy: { subject: ZeropsUserId.make("studio-viewer") },
    },
    ...(["codex", "antigravity", "grok", "cursor"] as const).map((agentId) => ({
      agentId,
      credPresent: false,
      flagOAuth: false,
      flagToken: false,
      state: "not-authorized" as const,
      providerAuth: "unknown" as const,
    })),
  ],
});
const wrenPage = mateLinesPage([wrenAuth, ...fixtureMateAgentSettings(wrenConfig)]);
const wrenSettings: EvidenceFixture<ProjectPageProps> = {
  ...wrenPage,
  evidence: {
    ...wrenPage.evidence,
    atomSeeds: {
      ...wrenPage.evidence.atomSeeds,
      connectedEnvironments: [fixtureRelayEnvironment(wrenEnvironment, "Wren")],
    },
  },
};

export const projectPageFixtures = {
  default: teaVaults(false),
  "vault-arrival": teaVaults(true),
  "places-dns": waitingForDns,
  "place-detail": openSettings(waitingForDns, "places", { place: "tea-production" }),
  "mate-detail": openSettings(wrenSettings, "mates", { mate: "tea-wren" }),
  "mate-agent": openSettings(wrenSettings, "mates", {
    mate: "tea-wren",
    agentSettings: { agents: "providers", instanceId: claudeInstance },
  }),
  "mate-providers": openSettings(wrenSettings, "mates", {
    mate: "tea-wren",
    agentSettings: { agents: "providers" },
  }),
  "mate-usage-sources": openSettings(wrenSettings, "mates", {
    mate: "tea-wren",
    agentSettings: { agents: "usage" },
  }),
  "mate-agent-connecting": openSettings(mateLinesPage([wrenAuth]), "mates", {
    mate: "tea-wren",
    agentSettings: { agents: "providers", instanceId: claudeInstance },
  }),
  "environment-agents": {
    ...wrenSettings,
    props: { groupId: "tea", standaloneAgentEnvironment: wrenEnvironment },
    route: {
      path: "/environments/$environmentId/agents",
      entry: `/environments/${wrenEnvironment}/agents`,
    },
  },
  "mate-detail-held": openSettings(heldMatePage, "mates", { mate: heldMate.projectId }),
  "mates-add-closed": openSettings(heldMatePage, "mates"),
  automation: openSettings(teaPage, "automation"),
  people: openSettings(teaPage, "people"),
  merging: openSettings(
    page("tea", "Tea", {
      arriving: [mergingRoster],
      facts: {
        ...draftModeLiterals.off,
        automaticSteps: { ...draftModeLiterals.off.automaticSteps, setBy: "studio-viewer" },
        mergers: { people: ["ada", "sam"], setBy: "studio-viewer", setAt: createdAt },
        newWorkStart: newWorkStartLiteral,
      },
    }),
    "merging",
  ),
  project: openSettings(
    page("tea", "Tea", {
      organization: { build: "dev" },
      commits: [projectCompute],
      usageReport: projectTokens,
    }),
    "project",
  ),
  "project-reader": openSettings(
    page("tea", "Tea", { organization: { build: "dev" }, roleCode: "READ_ONLY" }),
    "project",
  ),
  "page-acme": page("acme", "Acme", {
    stage: null,
    production: null,
    births: [birth("acme-stage", "Acme - Stage", "stage")],
  }),
  "page-playwisely": page("playwisely", "Playwisely", {
    stage: failed,
    production: empty,
    facts: { releaseOffer },
  }),
  "page-tea": teaPage,
  "page-acme-store": page("acme-store", "Acme Store", { morePlaces: true }),
  "page-ines-bakery": page("ines-bakery", "Ines Bakery", {
    facts: { releaseOffer: { ...releaseOffer, inFlight: "v1.2.1" } },
  }),
  "page-juno-notes": page("juno-notes", "Juno Notes", {
    production: empty,
    facts: { releaseOffer },
  }),
  "page-larkspur": page("larkspur", "Larkspur", { stage: empty, production: empty }),
  "page-harbor": page("harbor", "Harbor", {
    production: failed,
    productionJobs: [failedOnProduction],
    services: [webService("harbor-production", "FAILED")],
  }),
  "page-watchlist": page("watchlist", "Watchlist", {
    production: failed,
    productionJobs: [failedOnProduction],
    facts: { releaseOffer },
    detail: [brokenRelease],
  }),
  "tea-limited": page("tea", "Tea", { roleCode: "READ_ONLY", facts: { releaseOffer } }),
  "tea-undeclared": page("tea", "Tea", { declarationsRead: false }),
  "tea-held": page("tea", "Tea", { stage: stale, production: checking }),
  "line-calm": page("tea", "Tea"),
  "line-calm-empty": page("tea", "Tea", { stage: empty }),
  "line-calm-deploying": page("tea", "Tea", { stage: deploying, stageJobs: [buildingOnStage] }),
  "line-calm-checking": page("tea", "Tea", { stage: checking }),
  "line-calm-failed": page("tea", "Tea", { stage: failed }),
  "line-stuck": page("tea", "Tea", {
    production: failed,
    productionJobs: [failedOnProduction],
    facts: { releaseOffer },
    detail: [brokenRelease],
  }),
  "line-busy": page("tea", "Tea", { stage: deploying, production: deploying }),
  "line-notlive": page("tea", "Tea", { production: empty, facts: { releaseOffer } }),
  "line-nostage": page("tea", "Tea", { stage: null, detail: [stageRecipe] }),
  "line-once": page("brew", "Brew", { stage: null, placements: [heldStage] }),
  "places-setup": page("tea", "Tea", {
    stage: null,
    production: null,
    organization: { build: "dev" },
  }),
  "once-full": teaPlaces(),
  "once-bare": page("tea", "Tea"),
  "once-full-code": codePage(repos.value[0]),
  "code-synced": codePage(mirroredRepo),
  "code-syncing": codePage({ ...mirroredRepo, mirror: { syncedAt: null, divergedSince: null } }),
  "code-diverged": codePage({
    ...mirroredRepo,
    mirror: { ...mirroredRepo.mirror, divergedSince: createdAt },
  }),
  "code-stopped": codePage({
    ...mirroredRepo,
    remote: { ...mirroredRepo.remote, invalidSince: createdAt },
  }),
  "mates-two": openSettings(page("tea", "Tea", { mates: roster.slice(0, 2) }), "mates"),
  "mate-lines": mateLinesPage(),
  "mate-ready-and-rule-stopped": openSettings(
    page("tea", "Tea", {
      detail: [
        {
          kind: "changes",
          value: overviewStandingLiterals.ruleStoppedWithReady.map((change) => ({
            ...change,
            appId: "tea",
            mateProjectId: "tea-wren",
          })),
        },
      ],
    }),
    "mates",
  ),
  "mates-three": openSettings(page("tea", "Tea", { mates: roster.slice(0, 3) }), "mates"),
  "mates-seven": openSettings(page("tea", "Tea", { mates: roster.slice(0, 7) }), "mates"),
  "mates-twelve": openSettings(page("tea", "Tea", { mates: roster }), "mates"),
  "mates-none": openSettings(page("tea", "Tea", { mates: [] }), "mates"),
  "mates-coming": openSettings(
    page("tea", "Tea", {
      mates: [],
      births: [birth("tea-coming", "Tea - Finch", "dev")],
    }),
    "mates",
  ),
  "mates-automated-one": openSettings(
    page("tea", "Tea", { mates: [], automated: ["Finch"] }),
    "automation",
  ),
  "mates-automated-three": openSettings(
    page("tea", "Tea", { mates: [], automated: ["Finch", "Lark", "Junco"] }),
    "automation",
  ),
  "outside-before": outsidePage(undefined),
  "outside-set": outsidePage(address),
  "outside-bare": outsidePage(null),
  "outside-reader": outsidePage(address, [], "READ_ONLY"),
  "outside-saving": outsidePage(undefined, [outsidePress({ address })]),
  "outside-removing": outsidePage(address, [outsidePress(null)]),
  "outside-refused": outsidePage(undefined, [outsidePress({ address }), refusedOutside]),
  devstage: page("tea", "Tea", {
    stage: null,
    placements: [
      { ...heldStage, projectId: "tea-devstage", appId: "tea", name: "Tea Dev", kind: "devstage" },
    ],
  }),
  "deploy-read-refused": page("tea", "Tea", { stage: refused }),
  "detail-refused": page("tea", "Tea", { commits: [readRefused] }),
  unread: fixture("tea", {}),
  undrawn: fixture("tea", {
    apps: [projectApp("tea", "Tea", { hiddenEnvironments: [{ id: "tea-stage", tier: "stage" }] })],
    projects: [],
  }),
  "no-access": fixture("tea", {
    apps: [projectApp("tea", "Tea")],
    projects: [],
    commits: [{ kind: "access", family: "hqApp", id: "tea", access: "denied" }],
  }),
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<ProjectPageProps>>;
