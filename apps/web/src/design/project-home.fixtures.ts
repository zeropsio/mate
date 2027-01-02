import type { ServiceStatus } from "@t3tools/client-runtime/zerops/platformStatus";
import { EnvironmentId, ThreadId, TurnId, type MateAttention } from "@t3tools/contracts";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqStage } from "@t3tools/shared/hqStage";
import type {
  HqNavigationChange,
  HqNavigationJob,
  HqNavigationRollout,
} from "@t3tools/shared/hqStream";
import type { HqWork, HqWorkRow } from "@t3tools/shared/hqWork";

import type { SettingsSearch } from "~/components/settingsNext/settingsNext.logic";
import type { CandidateHolding, ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";

import { fixtureMateLink, type EvidenceFixture, type FlowEvidence } from "./mount";
import { appSuspended } from "./navigation-apps.fixtures";
import {
  knownProjectFixture,
  failedMateListing,
  failedMateServices,
  failedWorker,
  matePlacement,
  mateTalk,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureEnvironment,
  projectFixtureOrg,
  projectFixtureWeb,
  stopServices,
  zeropsProject,
  type Birth,
} from "./project-page.fixtures";
import { minutesAgo, NOW } from "./time.fixtures";
import type { DesignText } from "@t3tools/shared/design/model";
import { designReadsIn } from "./designs-away.fixtures";
import {
  automationEvidence,
  AUTOMATION_SITUATIONS,
  type AutomationSituation,
} from "./project-automation.fixtures";
import { projectBoardFixtures } from "./project-board.fixtures";
import { PANEL_DESIGN_FILES } from "./designs.screens.fixtures";

const appId = "kettle";
const name = "Kettle";
const production = "kettle-production";
const amos = "kettle-amos";
const liveAt = "2026-11-25T10:00:00.000Z";
const sha = "d1f460480b2566d9038b5aaf28bae96581f44567";
const host = "weather.example.test";
const roleGroups = [
  ["OWNER", ["Ada", "Pavel"]],
  [
    "ADMIN",
    [
      "Eli",
      "Jana",
      "Jules",
      "Kai",
      "Lea",
      "Marek",
      "Nia",
      "Oskar",
      "Paula",
      "Ren",
      "Sam",
      "Tess",
      "Vera",
    ],
  ],
  ["BASIC_USER", ["Kim"]],
  ["NO_ACCESS", ["horejsi-prsi"]],
] as const;
const members = roleGroups.flatMap(([roleCode, names]) =>
  names.map((fullName) => {
    const userId = fullName.toLowerCase();
    return {
      id: userId === "ada" ? "studio-membership" : userId,
      userId,
      status: "ACTIVE",
      roleCode,
      user: { id: userId, fullName },
    };
  }),
);
const grant = { clientUserId: "horejsi-prsi", roleCode: "READ_ONLY" };
const accessCandidate = {
  id: "cyril",
  userId: "cyril",
  status: "ACTIVE",
  roleCode: "NO_ACCESS",
  canCreateProjects: true,
  user: { id: "cyril", fullName: "Cyril Stone" },
};
function kettleRoster(showAccess: boolean) {
  return projectFixtureBaseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
    {
      family: "organizationMembers",
      id: projectFixtureOrg,
      value: showAccess ? [...members, accessCandidate] : members,
      revision: { kind: "zerops", version: 1 },
    },
  ]);
}
const linksId = JSON.stringify([projectFixtureOrg, appId]);
/** Kettle's public links (`hqAppArtifacts`): a page Amos put at a link, and one Kim did. */
const kettleLinks = projectFixtureBaseline(`hq:${projectFixtureOrg}:artifacts:${linksId}`, [
  {
    family: "hqAppArtifacts",
    id: linksId,
    revision: { kind: "mate-link", sequence: 1 },
    value: [
      {
        id: "link-forecast",
        url: "https://links.example.test/a1b2c3d4",
        title: "Forecast accuracy, November",
        createdAt: "2026-12-20T09:12:00.000Z",
        expiresAt: "2027-03-20T09:12:00.000Z",
        mateProjectId: amos,
        createdBy: null,
        source: "page:conv-weather:Forecast accuracy, November",
        version: "asset-forecast-2",
      },
      {
        id: "link-units",
        url: "https://links.example.test/e5f6a7b8",
        title: "Metric and imperial units",
        createdAt: "2026-12-02T14:40:00.000Z",
        expiresAt: "2027-03-02T14:40:00.000Z",
        mateProjectId: null,
        createdBy: "kim",
        source: "page:conv-units:Metric and imperial units",
        version: "asset-units-1",
      },
    ],
  },
]);
const offerId = JSON.stringify([projectFixtureOrg, production]);
const accessOffers = projectFixtureBaseline(`hq:${projectFixtureOrg}:access-offers:${offerId}`, [
  {
    family: "hqAccessOffers",
    id: offerId,
    revision: { kind: "hq", incarnation: "fixture", revision: 1 },
    value: {
      may: { addMember: true },
      members: {
        "horejsi-prsi": { changeGrant: true, addMember: false },
        [accessCandidate.userId]: { changeGrant: false, addMember: true },
      },
    },
  },
]);
const version = {
  name: "v0.1.0",
  label: "v0.1.0",
  branch: "main",
  sha,
  commit: sha.slice(0, 7),
  taggedBy: undefined,
};
const live = stopServices(production, {
  state: "known",
  asOf: { ordinal: 1, atMs: Date.parse(liveAt) },
  coverage: "complete",
  freshness: { kind: "live" },
  value: { kind: "running", activatedAt: liveAt, version },
});
const weatherChange: HqChange = {
  appId,
  repos: [
    {
      repo: "weather",
      head: sha,
      mergedSha: sha,
      landedHead: sha,
      mergeability: "already_merged",
      behind: false,
    },
  ],
  number: 2,
  mateProjectId: amos,
  title: "Give Weather Wizard a wizarding-school forecast",
  body: "",
  state: "merged",
  openedAt: liveAt,
  mergedAt: liveAt,
  closedAt: null,
  updatedAt: liveAt,
  comments: 0,
  standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
  may: ["review"],
  asks: false,
  open: null,
};
const weatherDraft: HqChange = {
  ...weatherChange,
  number: 3,
  repos: [
    {
      repo: "weather",
      head: "a".repeat(40),
      mergedSha: null,
      landedHead: null,
      mergeability: "clean",
      behind: false,
    },
  ],
  title: "Turn Weather Wizard into the Hillside Almanac",
  state: "open",
  mergedAt: null,
  standing: { draft: null, change: { kind: "mergeable" } },
  may: ["review", "merge"],
  asks: true,
};

function navigationChange(change: HqChange): HqNavigationChange {
  return {
    repos: change.repos.map(({ repo, head }) => ({ repo, hasHead: head !== null })),
    number: change.number,
    mateProjectId: change.mateProjectId,
    title: change.title,
    state: change.state,
    updatedAt: change.updatedAt,
    standing: change.standing,
    may: change.may,
    asks: change.asks,
    open: null,
  };
}

/** The project's setup repository at `head`: a release is offered only from the setup files read. */
const setupRepo = (head: string) => ({
  role: "setup" as const,
  name: "group",
  mainHead: head,
  updatedAt: liveAt,
  remote: null,
  main: { branch: "main", head, movedAt: null, movedBy: null },
});

const detail = projectDetail(appId, [
  {
    kind: "repos",
    value: [
      setupRepo(sha),
      {
        role: "project",
        name: "weather",
        mainHead: sha,
        updatedAt: liveAt,
        remote: null,
        main: { branch: "main", head: sha, movedAt: null, movedBy: null },
      },
    ],
  },
  { kind: "recipe", tier: "stage", value: { state: "absent" } },
  {
    kind: "recipe",
    tier: "production",
    value: {
      state: "present",
      mainHead: sha,
      tierFacts: {
        corePackage: "LIGHT",
        services: [
          {
            hostname: "web",
            type: "nodejs@22",
            role: "app",
            repo: "weather",
            setup: "web",
            available: false,
            copies: 1,
          },
        ],
      },
      importYaml: `services:
  - hostname: web
    type: nodejs@22
    buildFromGit: https://hq.example.test/git/${projectFixtureOrg}/${appId}/weather.git
    zeropsSetup: web
`,
    },
  },
  { kind: "changes", value: [weatherDraft, weatherChange], unread: 0 },
  {
    kind: "releases",
    value: [
      {
        tag: version.name,
        sha,
        entries: [{ service: "web", sha }],
        by: "ada",
        at: liveAt,
        state: "approved",
        reason: null,
        rollbackOf: null,
        effects: [],
        tags: [],
      },
    ],
  },
]);

type HomeProps = { readonly groupId: string; readonly search: SettingsSearch };
type ProjectFacts = Parameters<typeof projectEvidence>[0];
const projectGrant = (name: string) => ({ clientUserId: name, roleCode: "READ_ONLY" });
const revision = { kind: "zerops", version: 1 } as const;

function peopleEvidence(roles: ReadonlyArray<string>, grants: ReadonlyArray<string>) {
  return projectFixtureBaseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
    {
      family: "organizationMembers",
      id: projectFixtureOrg,
      revision,
      value: [
        ...roles.map((name, at) => ({ name, roleCode: at === 0 ? "OWNER" : "ADMIN" })),
        ...grants.map((name) => ({ name, roleCode: "NO_ACCESS" })),
      ].map(({ name, roleCode }, at) => ({
        id: at === 0 ? "studio-membership" : name,
        userId: name,
        status: "ACTIVE",
        roleCode,
        user: { id: name, fullName: name },
      })),
    },
  ]);
}

const usageTotals = {
  tokens: "0",
  uncachedInput: "0",
  cachedInput: "0",
  cacheCreation: "0",
  output: "0",
  reasoning: "0",
  records: "0",
  unknownComponents: "0",
};
const noTokenSpend = {
  generation: { accounting: "1", access: "0".repeat(64), pricing: "design" },
  exactSince: liveAt,
  basis: "recorded-provider-usage-current-owner-and-app",
  state: "complete",
  coverage: [],
  coverageMore: false,
  totals: usageTotals,
  nativeCosts: {},
  pricing: {
    basis: "automatic-api-equivalent-estimate",
    revision: "design",
    costUsdNanos: "0",
    pricedModelEntries: "0",
    unpricedModelEntries: "0",
  },
  groups: [],
  groupsMore: false,
  detail: [],
  next: null,
} as const satisfies NonNullable<NonNullable<FlowEvidence["account"]>["usageReport"]>;

/** Each Zerops project's own spend read, as the project page reads them. */
function spendEvidence(costs: Readonly<Record<string, number>>) {
  const relative = [
    0, 0, 1, 2, 1, 3, 5, 2, 0, 0, 3, 4, 2, 0, 0, 1, 2, 4, 7, 3, 2, 1, 0, 0, 2, 4, 6, 3, 2,
  ];
  const sum = relative.reduce((acc, weight) => acc + weight, 0);
  const lastDay = new Date(NOW).toISOString().slice(0, 10);
  return Object.entries(costs).map(([id, total]) =>
    projectFixtureBaseline(`zerops:${projectFixtureOrg}:project-spend:${id}`, [
      {
        family: "projectSpend",
        id,
        revision,
        value: {
          byProject: {
            [id]: Object.fromEntries(
              relative.map((weight, at) => [
                new Date(Date.parse(lastDay) - (relative.length - 1 - at) * 86_400_000)
                  .toISOString()
                  .slice(0, 10),
                (total * weight) / sum,
              ]),
            ),
          },
          outsideProjects: {},
          byService: {},
          outsideServices: 0,
          names: {},
          complete: true,
          lastDay,
        },
      },
    ]),
  );
}

export function overviewAddress(projectId: string, domains: ReadonlyArray<string>) {
  return {
    id: `${projectId}-route`,
    value: {
      projectId,
      sslEnabled: true,
      isEditable: true,
      domains: domains.map((domainName) => ({
        domainName,
        dnsCheckStatus: "OK",
        sslStatus: "ACTIVE",
      })),
      locations: [{ path: "/", port: 80, serviceStackId: `${projectId}-web` }],
    },
  };
}

export function overviewCandidate(
  projectId: string,
  name: string,
  appId: string,
  appName: string,
): ZeropsCandidatePresentation {
  return {
    key: `${projectId}:zcp`,
    project: {
      ...zeropsProject(projectId, name, ["mate"]),
      hq: { appId, appName, kind: "mate", mate: { face: "Fern" } },
    },
    presence: "known",
    group: "connected",
    environmentId: EnvironmentId.make(projectId),
    service: { id: `${projectId}-zcp`, name: "zcp", status: "ACTIVE" },
  };
}

export function overviewMateActivity(
  projectId: string,
  title: string | null,
  reply: string | null,
  minutes: number,
  /** Its coding agent waits for its owner's sign-in. */
  signIn?: "needed",
  /** It asks its owner this and waits for the answer. */
  question?: string,
  /** It works now. */
  working?: true,
) {
  const at = minutesAgo(minutes);
  const threadId = ThreadId.make(`${projectId}-main`);
  const turnId = TurnId.make(`${projectId}-turn`);
  const attention: MateAttention = {
    source: {
      environmentId: EnvironmentId.make(projectId),
      epoch: 1,
      incarnation: "fixture",
      revision: 1,
    },
    mainThreadId: threadId,
    lastThreadId: threadId,
    working: working === true ? 1 : 0,
    waiting: question === undefined ? 0 : 1,
    results: working === true ? [] : [{ threadId, turnId, completedAt: at }],
    questions: question === undefined ? [] : [{ threadId, turnId, kind: "input" }],
    truncated: false,
  };
  return [
    projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mates`, [
      {
        family: "hqMate",
        id: projectId,
        revision: { kind: "hq", incarnation: "fixture", revision: 1 },
        value: {
          presence: { online: true, since: liveAt, overview: "live" },
          overview: {
            identity: {
              environmentId: attention.source.environmentId,
              serverVersion: "0.16.400",
              ...(signIn === undefined ? {} : { signIn, runsWithoutSignIn: false }),
            },
            crew: { status: "off" },
            logins: {},
            ...mateTalk({
              projectId,
              asked: title,
              said: question ?? reply,
              at,
              does: working === true ? "working" : question === undefined ? undefined : "question",
            }),
          },
          attention,
          attentionState: "live",
          unread: [],
        },
      },
    ]),
    projectFixtureBaseline(`hq:${projectFixtureOrg}:mate-attention`, [
      {
        family: "mateAttention",
        id: projectId,
        revision: { kind: "hq", incarnation: "fixture", revision: 1 },
        value: attention,
      },
    ]),
  ];
}

export function overviewStop(
  projectId: string,
  title: string,
  tier: "production" | "stage",
  hosts: ReadonlyArray<string>,
  status: ServiceStatus,
  appId: string,
  appName: string,
): ZeropsCandidatePresentation & CandidateHolding {
  const serviceId = `${projectId}-web`;
  return {
    key: projectId,
    project: {
      ...zeropsProject(projectId, title),
      hq: { appId, appName, kind: tier, mate: null },
    },
    presence: "known",
    group: "unavailable",
    missingContainer: true,
    addresses: hosts.map((host) => ({
      host,
      service: "web",
      serviceId,
      port: 80,
      url: `https://${host}`,
      ownDomain: !host.endsWith(".zerops.app"),
      state: "live",
      answers: "serves",
      open: true,
    })),
    services: {
      hostnames: ["web"],
      deployedAt: liveAt,
      deployable: [{ serviceId, hostname: "web" }],
      statuses: [{ hostname: "web", status, runtime: true }],
      pools: [],
    },
  };
}

const noOpenRelease: HqWork = {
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

function overviewFixture(
  groupId: string,
  facts: ProjectFacts,
  candidates: ReadonlyArray<ZeropsCandidatePresentation>,
  search: SettingsSearch = {},
  work = noOpenRelease,
  /** The Work rows HQ lists beside it, by their change's key (`c:5`). */
  workRows: ReadonlyArray<HqWorkRow> = [],
): EvidenceFixture<HomeProps> {
  const evidence = projectEvidence({
    organization: { build: "dev", viewer: { firstSignedInAt: null, founder: false } },
    ...facts,
    commits: [
      ...(facts.commits ?? []),
      ...(facts.apps?.some(({ id }) => id === groupId)
        ? [
            projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-app-work:${groupId}`, [
              {
                family: "hqAppWork",
                id: `${groupId}/work`,
                revision: { kind: "hq", incarnation: "fixture", revision: 1 },
                value: { kind: "summary", value: work },
              },
              ...workRows.map((row) => ({
                family: "hqAppWork" as const,
                id: `${groupId}/work:c:${String(row.change)}`,
                revision: { kind: "hq" as const, incarnation: "fixture", revision: 1 },
                value: { kind: "row" as const, value: row },
              })),
            ]),
          ]
        : []),
      // Listings omit empty grant sets. Each project's own read says everyone it grants to.
      ...(facts.projects ?? []).flatMap((project) =>
        project.userRoles === undefined
          ? []
          : [
              projectFixtureBaseline(`zerops:${projectFixtureOrg}:project:${project.id}`, [
                {
                  family: "project",
                  id: project.id,
                  value: { ...project, lastUpdate: project.lastUpdate ?? liveAt },
                  revision: { kind: "zerops", version: null },
                },
              ]),
            ],
      ),
      ...candidates
        .filter((candidate) => candidate.group === "connected")
        .map((mate) =>
          fixtureMateLink(
            projectFixtureOrg,
            mate.project.id,
            mate.key,
            EnvironmentId.make(mate.project.id),
          ),
        ),
    ],
  });
  return {
    kind: "evidence",
    props: { groupId, search },
    route: { path: "/group/$groupId/settings", entry: `/group/${groupId}/settings` },
    evidence: {
      ...evidence,
      ...(evidence.account === undefined
        ? {}
        : {
            account: { ...evidence.account, usageReport: noTokenSpend },
          }),
      atomSeeds: {
        ...evidence.atomSeeds,
        candidates: knownProjectFixture(candidates),
      },
    },
  };
}

function stoppedOverview(
  search: SettingsSearch = {},
  prodStatus: ServiceStatus = "CONTAINER_FAILED",
) {
  const id = "harbor";
  const name = "Harbor shop";
  const prod = "harbor-production";
  const stage = "harbor-stage";
  const eu = "harbor-eu";
  const roleNames = ["Ada", "Pavel", "Jules", "Kai", "Lea", "Sam", "Tess", "Vera"];
  const granted = Array.from({ length: 24 }, (_, at) => `Developer ${at + 1}`);
  const mateWork = [
    ["Juno", "Improve checkout", "Checkout is faster.", 4],
    ["Finch", "Show stock levels", "Stock counts are live.", 7],
    ["Lark", "Add delivery estimates", "Delivery dates added.", 12],
    ["Wren", "Check refunds", "Refunds are covered.", 16],
    ["Sage", "Add order receipts", "Receipts are ready.", 23],
  ] as const;
  const matesWithChanges = mateWork.map(([mate, title, reply, at]) => ({
    mate: overviewCandidate(`${id}-${mate.toLowerCase()}`, mate, id, name),
    title,
    reply,
    at,
  }));
  const mates = [
    ...matesWithChanges.map(({ mate }) => mate),
    overviewCandidate(`${id}-nova`, "Nova", id, name),
    overviewCandidate(`${id}-kit`, "Kit", id, name),
  ];
  const changes = matesWithChanges.map(({ mate, title, at }, index): HqChange => ({
    ...weatherDraft,
    appId: id,
    repos: weatherDraft.repos.map((entry) => ({ ...entry, repo: "harbor-web" })),
    number: index + 1,
    mateProjectId: mate.project.id,
    title,
    updatedAt: minutesAgo(at),
    asks: false,
  }));
  const version = {
    name: "v2.3.9",
    label: "v2.3.9",
    branch: "main",
    sha,
    commit: sha.slice(0, 7),
    taggedBy: undefined,
  };
  const running = knownProjectFixture({ kind: "running" as const, activatedAt: liveAt, version });
  const nextSha = "9c1e2a41f6a4c5229dc0d8bdad8ce94419f6b541";
  const nextVersion = {
    name: undefined,
    label: nextSha.slice(0, 7),
    branch: "main",
    sha: nextSha,
    commit: nextSha.slice(0, 7),
    taggedBy: undefined,
  };
  const nextRelease = "v2.4.0";
  const reportedAt = minutesAgo(1);
  const deploy = {
    id: "harbor-release-web",
    kind: "deploy",
    service: "web",
    sha: nextSha,
    state: "failed",
    cause: "release",
    ref: nextRelease,
    reason: "The payments service stopped during startup.",
    appVersionId: null,
    processId: null,
    requestedBy: "Ada",
    at: reportedAt,
    endedAt: reportedAt,
    supersededBy: null,
  } as const;
  const stops = [
    overviewStop(
      prod,
      "Production",
      "production",
      ["harbor.shop", "checkout.harbor.shop", "www.harbor.shop", "api.harbor.shop"],
      prodStatus,
      id,
      name,
    ),
    overviewStop(stage, "Stage", "stage", ["web-harbor-stage.zerops.app"], "ACTIVE", id, name),
    overviewStop(eu, "Stage EU", "stage", ["web-harbor-eu.zerops.app"], "ACTIVE", id, name),
  ];
  return overviewFixture(
    id,
    {
      viewerId: "Ada",
      apps: [
        projectApp(id, name, {
          projectIds: [...mates.map((mate) => mate.project.id), prod, stage, eu],
          environments: [
            projectFixtureEnvironment(prod, "production", "Production", 1, [deploy]),
            projectFixtureEnvironment(stage, "stage", "Stage", 1),
            projectFixtureEnvironment(eu, "stage", "Stage EU", 2),
          ],
          changes: changes.map(navigationChange),
          mergers: { people: [], setBy: "Ada", setAt: liveAt },
        }),
      ],
      placements: mates.map((mate, at) => {
        const placement = matePlacement(id, mate.project.id, mate.project.name, {
          mine: at === 0,
          entry: at === 0 ? "operates" : "watches",
        });
        return at < 5 ? placement : { ...placement, mate: { ...placement.mate, automated: true } };
      }),
      projects: [
        ...mates.map((mate) => ({ ...mate.project, userRoles: [] })),
        { ...zeropsProject(prod, "Harbor Production"), userRoles: granted.map(projectGrant) },
        { ...zeropsProject(stage, "Stage"), userRoles: [] },
        { ...zeropsProject(eu, "Stage EU"), userRoles: [] },
      ],
      services: [
        {
          ...projectFixtureWeb(prod, prodStatus),
          activeAppVersion: { id: sha, name: `${version.name} ${version.commit}`, source: "GIT" },
        },
        projectFixtureWeb(stage),
        projectFixtureWeb(eu),
      ],
      routings: stops.map((stop) =>
        overviewAddress(stop.project.id, stop.addresses?.map((address) => address.host) ?? []),
      ),
      stopServices: {
        [prod]: stopServices(prod, running),
        [stage]: stopServices(
          stage,
          knownProjectFixture({ kind: "running", activatedAt: liveAt, version: nextVersion }),
        ),
        [eu]: stopServices(
          eu,
          knownProjectFixture({ kind: "deploying", previous: null, version: nextVersion }),
        ),
      },
      commits: [
        peopleEvidence(roleNames, granted),
        // Every project the Cost door sums is read; the Mates but Juno cost nothing.
        ...spendEvidence({
          ...Object.fromEntries(mates.map((mate) => [mate.project.id, 0])),
          [prod]: 96.1,
          [stage]: 31.6,
          [eu]: 12.4,
          "harbor-juno": 56.5,
        }),
        ...matesWithChanges.flatMap(({ mate, title, reply, at }) =>
          overviewMateActivity(mate.project.id, title, reply, at),
        ),
        projectDetail(id, [
          { kind: "changes", value: changes, unread: 0 },
          {
            kind: "releases",
            value: [
              {
                tag: nextRelease,
                sha: nextSha,
                entries: [{ service: "web", sha: nextSha }],
                by: "Ada",
                at: reportedAt,
                state: "approved",
                reason: null,
                rollbackOf: null,
                effects: [],
                tags: [],
              },
              {
                tag: version.name,
                sha,
                entries: [{ service: "web", sha }],
                by: "Ada",
                at: liveAt,
                state: "approved",
                reason: null,
                rollbackOf: null,
                effects: [],
                tags: [],
              },
            ],
          },
          {
            kind: "repos",
            value: ["harbor-web", "harbor-api", "harbor-infra"].map((repo, at) => ({
              role: "project",
              name: repo,
              mainHead: sha,
              main: { branch: "main", head: sha, movedAt: null, movedBy: null },
              updatedAt: liveAt,
              remote:
                at === 2
                  ? null
                  : {
                      url: `https://github.com/harbor/${repo}.git`,
                      repositoryId: String(at + 1),
                      keptAt: liveAt,
                      keptBy: "Ada",
                      expiresAt: null,
                      invalidSince: at === 0 ? null : liveAt,
                      via: at === 0 ? "app" : "token",
                      githubAppId: at === 0 ? 7 : null,
                    },
              ...(at === 0 ? { mirror: { syncedAt: liveAt, divergedSince: null } } : {}),
            })),
          },
        ]),
      ],
    },
    [...mates, ...stops],
    search,
  );
}

const stageSetupFailed: HqOperation = {
  id: "kettle-stage-setup",
  kind: "environment",
  tier: "stage",
  phase: "project_requested",
  at: minutesAgo(4),
  acceptedAt: minutesAgo(6),
  failure: { step: "create", origin: "hq", code: "refused", at: minutesAgo(4) },
};

/**
 * Kettle, read by its owner, or — `held` — its owner where GitHub's lost connection holds
 * Amos's checked change and Amos waits for their sign-in.
 */
function kettle(
  search: SettingsSearch,
  held = false,
  work = noOpenRelease,
  operation?: HqOperation,
  costs = { production: 0.26, mate: 2.5 },
  births: ReadonlyArray<Birth> = [],
  situation?: AutomationSituation,
): EvidenceFixture<HomeProps> {
  const workKey = "c:3";
  const automation =
    situation === undefined ? null : automationEvidence(situation, appId, matePlacement);
  const pool = automation?.mates ?? [];
  const standing = held
    ? ({ draft: null, change: { kind: "blocked", reason: "GitHub disconnected" } } as const)
    : ({ draft: { kind: "ready" }, change: null } as const);
  const access = search.tab === "access";
  const amosMate = matePlacement(appId, amos, "Amos", {
    mine: true,
    entry: "operates",
    ...(held ? { ownerUserId: "ada" } : {}),
  });
  const amosPlacement = {
    ...amosMate,
    mate: {
      ...amosMate.mate,
      work: {
        key: workKey,
        state: held ? "checked" : "making",
        title: weatherDraft.title,
        standing,
        liveTag: null,
        busy: [],
        failed: [],
      },
    },
  } as const;
  return overviewFixture(
    appId,
    {
      viewerId: "ada",
      membershipId: "studio-membership",
      roleCode: automation?.member === true ? "READ_WRITE" : "OWNER",
      apps: [
        projectApp(appId, name, {
          births: [...births, ...(automation?.coming ?? []).map((each) => automatedBirth(...each))],
          projectIds: [amos, production, ...pool.map((each) => each.projectId)],
          ...(automation === null ? {} : { intake: automation.intake }),
          environments: [projectFixtureEnvironment(production, "production", "Production")],
          asks: { [workKey]: { kind: held ? "reconnect" : "accept", since: liveAt } },
          ...(held
            ? {
                waits: [{ kind: "sign-in", key: amos, need: "first-sign-in", mate: amos }],
              }
            : {}),
          changes: [navigationChange(held ? { ...weatherDraft, standing } : weatherDraft)],
          // A place's own creation is its entry of HQ's `application.places`.
          ...(operation === undefined
            ? {}
            : {
                places: [
                  {
                    name: operation.tier === "production" ? "production" : "stage",
                    tier: operation.tier === "production" ? "production" : "stage",
                    operation,
                  },
                ],
              }),
        }),
      ],
      placements: [amosPlacement, ...(automation?.placements ?? [])],
      projects: [
        {
          ...zeropsProject(amos, "Amos", ["mate"]),
          userRoles: [grant],
        },
        ...pool.map((each) => zeropsProject(each.projectId, each.name, ["mate"])),
        {
          ...zeropsProject(production, "Kettle Production"),
          userRoles: [grant],
        },
      ],
      services: [
        {
          ...projectFixtureWeb(production),
          activeAppVersion: { id: sha, name: `${version.name} ${version.commit}`, source: "GIT" },
        },
      ],
      routings: [overviewAddress(production, [host])],
      stopServices: { [production]: live },
      commits: [
        kettleRoster(access),
        kettleLinks,
        ...(automation?.commits ?? []),
        ...(held
          ? [
              projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-org-waits`, [
                {
                  family: "hqOrgWaits",
                  id: projectFixtureOrg,
                  revision: { kind: "hq", incarnation: "fixture", revision: 1 },
                  value: { rows: [appSuspended(1)] },
                },
              ]),
            ]
          : []),
        ...(access ? [accessOffers] : []),
        detail,
        ...spendEvidence({ [production]: costs.production, [amos]: costs.mate }),
        ...overviewMateActivity(
          amos,
          weatherDraft.title,
          "The preview is ready.",
          2,
          held ? "needed" : undefined,
        ),
        ...pool.flatMap((each) =>
          overviewMateActivity(
            each.projectId,
            each.task?.title ?? null,
            null,
            each.minutes,
            undefined,
            undefined,
            each.working,
          ),
        ),
      ],
    },
    [
      overviewCandidate(amos, "Amos", appId, name),
      ...pool.map((each) => {
        const candidate = overviewCandidate(each.projectId, each.name, appId, name);
        return {
          ...candidate,
          project: {
            ...candidate.project,
            hq: {
              ...candidate.project.hq!,
              mate: { face: each.face, automated: true, task: each.task },
            },
          },
        };
      }),
      overviewStop(production, "Production", "production", [host], "ACTIVE", appId, name),
    ],
    search,
    work,
  );
}

/** Kettle's held change and Amos's sign-in, on the Overview's card (`overview.fixtures`). */
export const kettleHeldOverview = {
  ...kettle({}, true),
  route: { path: "/zerops", entry: "/zerops" },
} as const;

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];

/** The reads a project's page waits on, in the order a cold load usually meets them. */
type PageRead =
  | "head"
  | "places"
  | "mates"
  | "access"
  | "grants"
  | "spend"
  | "tokens"
  | "code"
  | "release";

/** Which read a fixture commit is, by the scope it commits. */
function readOf(commit: Commit): PageRead | "session" {
  const scope = "scope" in commit ? commit.scope : "";
  const kind = scope.split(":")[2] ?? "";
  if (kind === "organization-user") return "session";
  if (
    [
      "hq-apps",
      "hq-structures",
      "hq-app-changes",
      "hq-app-releases",
      "hq-app-deploys",
      "hq-app-board",
      "hq-placements",
      "hq-births",
      "hq-organization",
      // The project's designs come with its navigation; their pages through HQ too.
      "hq-app-designs",
      "git-browse",
    ].includes(kind)
  )
    return "head";
  if (["hq-mates", "mate-attention"].includes(kind) || scope.endsWith(":link")) return "mates";
  if (["members", "access-offers"].includes(kind)) return "access";
  // Each place's own read, asked once HQ names the project's places.
  if (kind === "project") return "grants";
  if (kind === "project-spend") return "spend";
  if (kind === "hq-app-detail") return "code";
  if (kind === "hq-app-work") return "release";
  return "places";
}

/**
 * The same page with each read landing at its own time from the first frame (the person's own
 * membership is there from sign-in): what a cold load, or a slow one, draws on its way.
 */
function arriving(
  fixture: EvidenceFixture<HomeProps>,
  at: Readonly<Record<PageRead, number>>,
): EvidenceFixture<HomeProps> {
  const { account, atomSeeds } = fixture.evidence;
  if (account === undefined) return fixture;
  const reads = Object.groupBy(account.commits, readOf);
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      account: { ...account, commits: reads.session ?? [], usageAtMs: at.tokens },
      atomSeeds: {},
      arrivals: (Object.keys(at) as ReadonlyArray<PageRead>).map((read) => ({
        atMs: at[read],
        commits: reads[read] ?? [],
        ...(read === "places"
          ? {
              ...(atomSeeds?.candidates === undefined ? {} : { candidates: atomSeeds.candidates }),
              ...(atomSeeds?.stopServices === undefined
                ? {}
                : { stopServices: atomSeeds.stopServices }),
            }
          : {}),
      })),
    },
  };
}

/**
 * A cold load as filmed: Zerops' small reads first, HQ's from 0.8 s, the organization's whole
 * project listing (the largest read) with the release last.
 */
const COLD = {
  access: 300,
  spend: 300,
  tokens: 800,
  head: 1500,
  mates: 1500,
  code: 1500,
  grants: 1850,
  places: 2000,
  release: 2000,
};
/** A slow load with HQ first: its navigation at 2 s, Zerops' reads at 5 s, the rest at 9 s. */
const SLOW = {
  head: 2000,
  mates: 2000,
  tokens: 2000,
  places: 5000,
  access: 5000,
  grants: 5000,
  spend: 5000,
  code: 9000,
  release: 9000,
};

/** Kettle's page `search` in each situation of its Automation. */
function automationStates<Page extends string>(page: Page, search: SettingsSearch) {
  return Object.fromEntries(
    AUTOMATION_SITUATIONS.map((situation) => [
      `${page}-${situation}`,
      kettle(search, false, noOpenRelease, undefined, undefined, [], situation),
    ]),
  ) as Record<`${Page}-${AutomationSituation}`, EvidenceFixture<HomeProps>>;
}

/** An automated Mate HQ is making for Kettle: a birth alone, no project of its own yet. */
const automatedBirth = (mate: string, tint: string, shape: string): Birth =>
  ({
    id: `birth-${mate.toLowerCase()}`,
    face: `${tint}:${shape}`,
    startedAt: new Date(NOW - 20_000).toISOString(),
    projectId: null,
    intent: {
      projectName: mate,
      recipe: { kind: "none" },
      agents: [],
      standUp: true,
      automated: true,
      placement: { role: "dev", name: mate, chief: false },
      location: null,
    },
    operation: {
      kind: "birth",
      phase: "accepted",
      at: new Date(NOW - 20_000).toISOString(),
      acceptedAt: new Date(NOW - 20_000).toISOString(),
    },
    state: "running",
    offers: [],
  }) as unknown as Birth;

/** Kettle with v0.2.0 ready to release, the step that heads its Overview. */
function kettleReleasing(search: SettingsSearch = {}): EvidenceFixture<HomeProps> {
  return kettle(search, false, {
    ...noOpenRelease,
    release: {
      ...noOpenRelease.release,
      candidate: sha,
      carries: ["c:2"],
      gate: "open",
      reason: null,
      tag: "v0.2.0",
    },
    live: { tag: version.name, at: liveAt },
  });
}

/** A page whose Mates spent tokens on a model HQ has no price for: the spend is a floor. */
function unpricedTokens(fixture: EvidenceFixture<HomeProps>): EvidenceFixture<HomeProps> {
  const { account } = fixture.evidence;
  if (account === undefined || fixture.kind !== "evidence") return fixture;
  const day = new Date(NOW).toISOString().slice(0, 10);
  const tokens = { ...usageTotals, tokens: "120000", records: "3" };
  const usageReport = {
    ...noTokenSpend,
    totals: tokens,
    pricing: { ...noTokenSpend.pricing, costUsdNanos: null, unpricedModelEntries: "3" },
    groups: [
      { key: day, period: day, totals: tokens, costUsdNanos: null, unpricedModelEntries: "3" },
    ],
  };
  return { ...fixture, evidence: { ...fixture.evidence, account: { ...account, usageReport } } };
}

/**
 * Almanac, live at v0.1.4 since 12:21 with three changes merged since: its Production and Stage
 * rows as the place names say them (`stage`), its next release on its one Mate's main's preview
 * where it has no Stage (`mate`), and on each of two Mates' (`mates`); and with no Production yet,
 * one merged change waiting for the first (`first`): its Stage row says what goes out.
 */
const FIRST_ONE = ["Hourly forecast on the home page"];
const FIRST_MANY = [
  "Hourly forecast on the home page",
  "Rain alerts by postcode",
  "Pollen count beside the forecast",
  "A week ahead in one row",
  "Sunrise and sunset on the map",
  "Wind gusts in the hourly view",
  "Saved places",
  "Metric and imperial switch",
  "Air quality from the nearest station",
  "Snow depth on mountain pages",
  "UV index warnings",
  "Share a forecast as a picture",
  "Frost dates for gardeners",
  "A darker map at night",
  "Faster first load on phones",
];

/** The changes merged since v0.1.4 that the next release carries (`c:23`, `c:26`, `c:27`). */
const NEXT_CHANGES = [
  { change: 23, title: "Hourly forecast on the home page" },
  { change: 26, title: "Rain alerts by postcode" },
  { change: 27, title: "Pollen count beside the forecast" },
];

/**
 * A Stage as HQ carries it on navigation: QA builds main on every push and runs its head; Demo
 * builds the release branch only manually and is behind it, its Update offered.
 */
function fixtureStage(source: string, head: string): HqStage {
  const main = source === "main";
  return {
    source: main ? { kind: "main" } : { kind: "branch", branch: source },
    follow: {
      afterMerge: main ? "every-push" : "manual",
      may: ["set"],
    },
    selection: [
      {
        repo: "almanac",
        sha: main ? head : "4f2a91c".padEnd(40, "0"),
        cause: main ? "merge" : "update",
        by: main ? null : "user-cleo",
        at: minutesAgo(main ? 40 : 3 * 24 * 60),
        sourceSha: main ? head : "9b13e07".padEnd(40, "0"),
        behind: !main,
      },
    ],
    may: main ? [] : ["update"],
  };
}

const ALMANAC_HEAD = "c0ffee1".padEnd(40, "0");

function almanac(
  variant:
    | "stage"
    | "stages"
    | "stages-creating"
    | "mate"
    | "mates"
    | "service-failed"
    | "first"
    | "first-many",
  demoJobs?: ReadonlyArray<HqNavigationJob>,
  roleCode: "OWNER" | "READ_ONLY" = "OWNER",
  demoHeld = false,
  rollouts?: ReadonlyArray<HqNavigationRollout>,
): EvidenceFixture<HomeProps> {
  const id = "almanac";
  const name = "Almanac";
  const prod = "almanac-production";
  const stage = "almanac-stage";
  const lark = "almanac-lark";
  const wren = "almanac-wren";
  const head = ALMANAC_HEAD;
  const first = variant === "first" || variant === "first-many";
  const withStage = variant === "stage" || first;
  const withProduction = !first;
  // Several Stages, each its own project, source and rule (the `stages` proposal): qa follows
  // main, demo the release branch.
  const stages: ReadonlyArray<readonly [string, string, string]> =
    variant === "stages" || variant === "stages-creating"
      ? [
          ["almanac-qa", "QA", "main"],
          ["almanac-demo", "Demo", "release"],
          ...(variant === "stages-creating" ? [["almanac-beta", "Beta", "main"] as const] : []),
        ]
      : [];
  // A Stage HQ still brings up (`birth`), its project made and no service yet: being created.
  const making = (projectId: string) => projectId === "almanac-beta";
  // The changes the first release carries: one, or as many as the line can hold and more.
  const waiting = (variant === "first-many" ? FIRST_MANY : FIRST_ONE).map((title, index) => ({
    change: 5 + index,
    title,
  }));
  const failed = variant === "service-failed";
  const mates = variant === "mates" || failed ? [lark, wren] : [lark];
  const services = (projectId: string, hosts: ReadonlyArray<readonly [string, string]>) =>
    hosts.map(([service, host]) => ({
      service: {
        ...projectFixtureWeb(projectId),
        id: `${projectId}-${service}`,
        name: service,
        activeAppVersion: {
          id: head,
          name: `v0.1.4 ${head.slice(0, 7)}`,
          source: "GIT",
          created: "2026-12-13T12:21:00.000Z",
          lastUpdate: "2026-12-13T12:21:00.000Z",
        },
      },
      routing: {
        id: `${projectId}-${service}-route`,
        value: {
          projectId,
          sslEnabled: true,
          isEditable: false,
          domains: [{ domainName: host, dnsCheckStatus: "OK", sslStatus: "ACTIVE" }],
          locations: [{ path: "/", port: 80, serviceStackId: `${projectId}-${service}` }],
        },
      },
    }));
  const places = [
    ...(withProduction
      ? services(prod, [
          ["app", "almanac.example.com"],
          ["api", "api.almanac.example.com"],
        ])
      : []),
    ...(withStage
      ? services(stage, [
          ["app", "app-616b-3000.prg1.zerops.app"],
          ["api", "api-616b-8080.prg1.zerops.app"],
        ])
      : []),
    ...stages
      .filter(([projectId]) => !making(projectId))
      .flatMap(([projectId, stageName]) =>
        services(projectId, [
          ["app", `app-${stageName.toLowerCase()}-3000.prg1.zerops.app`],
          ["api", `api-${stageName.toLowerCase()}-8080.prg1.zerops.app`],
        ]),
      ),
  ];
  const listing = (projectId: string) =>
    projectFixtureBaseline(
      `zerops:${projectFixtureOrg}:project-services:${projectId}`,
      places
        .filter(({ service }) => service.projectId === projectId)
        .map(({ service }) => ({ family: "service", id: service.id, value: service, revision })),
    );
  const main = (mate: string, part: string, state: "running" | "building") => ({
    slot: "main" as const,
    repo: "almanac",
    part: `${part}stage`,
    host: `${part}stage`,
    commit: state === "running" ? head : "b".repeat(40),
    address: `https://${part}stage-${mate.slice(-4)}-3000.prg1.zerops.app`,
    state,
  });
  const runs: Readonly<Record<string, ReadonlyArray<ReturnType<typeof main>>>> = {
    [lark]: [
      main(lark, "app", "running"),
      main(lark, "api", "running"),
      main(lark, "admin", "building"),
    ],
    [wren]: [main(wren, "app", "running"), main(wren, "api", "running")],
  };
  const mateName = (projectId: string) => (projectId === lark ? "Lark" : "Wren");
  return overviewFixture(
    id,
    {
      viewerId: "ada",
      membershipId: "studio-membership",
      roleCode,
      apps: [
        projectApp(id, name, {
          ...(rollouts === undefined ? {} : { rollouts }),
          // People open the app part: Production's own domain stands on it.
          frontDoor: "app",
          projectIds: [
            ...mates,
            ...(withProduction ? [prod] : []),
            ...(withStage ? [stage] : []),
            ...stages.map(([projectId]) => projectId),
          ],
          environments: [
            ...(withProduction
              ? [projectFixtureEnvironment(prod, "production", "Production")]
              : []),
            ...(withStage ? [projectFixtureEnvironment(stage, "stage", "Stage")] : []),
            ...stages.map(([projectId, stageName, source], at) => ({
              ...projectFixtureEnvironment(
                projectId,
                "stage",
                stageName,
                at + 1,
                projectId === "almanac-demo" ? demoJobs : undefined,
              ),
              sources: [source],
              stage: {
                ...fixtureStage(source, head),
                ...(demoJobs === undefined || projectId !== "almanac-demo"
                  ? {}
                  : {
                      held: demoHeld ? { change: 41 } : null,
                      // The setup files Demo runs by, which adding a service to it reads.
                      selection: [
                        ...fixtureStage(source, head).selection,
                        {
                          repo: "group",
                          sha: ALMANAC_HEAD,
                          cause: "update",
                          by: "user-cleo",
                          at: minutesAgo(3 * 24 * 60),
                          sourceSha: ALMANAC_HEAD,
                          behind: false,
                        },
                      ],
                    }),
              },
              environmentId: `env-${projectId}`,
              deleteProjectOnRemoval: true,
              ...(making(projectId) ? { birth: { ended: false } } : {}),
            })),
          ],
        }),
      ],
      placements: mates.map((mate) => {
        const placed = matePlacement(id, mate, mateName(mate));
        return failed && mate === wren ? failedWorker(placed) : placed;
      }),
      projects: [
        ...mates.map((mate) => zeropsProject(mate, mateName(mate), ["mate"])),
        ...(withProduction ? [zeropsProject(prod, "almanac-production")] : []),
        ...(withStage ? [zeropsProject(stage, "almanac-stage")] : []),
        ...stages.map(([projectId, stageName]) => zeropsProject(projectId, stageName)),
      ],
      services: [
        ...places.map(({ service }) => service),
        ...(failed ? failedMateServices(wren) : []),
      ],
      routings: places.map(({ routing }) => routing),
      commits: [
        ...(failed ? [failedMateListing(wren)] : []),
        ...(withProduction ? [listing(prod)] : []),
        ...(withStage ? [listing(stage)] : []),
        ...stages.map(([projectId]) => listing(projectId)),
        // Its access and spend cards drawn whole, as the page reads them.
        ...(stages.length === 0
          ? []
          : [
              peopleEvidence(["ada", "ben", "cleo"], []),
              ...spendEvidence({
                [prod]: 48.2,
                [lark]: 6.4,
                ...Object.fromEntries(
                  stages.map(([projectId], at) => [projectId, at === 0 ? 14.3 : 9.8]),
                ),
              }),
            ]),
        projectDetail(id, [
          {
            kind: "repos",
            value: [
              ...(demoJobs === undefined ? [] : [setupRepo(head)]),
              {
                role: "project",
                name: "almanac",
                mainHead: head,
                updatedAt: liveAt,
                remote: null,
                main: { branch: "main", head: head, movedAt: null, movedBy: null },
              },
            ],
          },
          ...(demoJobs === undefined
            ? []
            : [
                {
                  kind: "recipe" as const,
                  tier: "stage" as const,
                  value: {
                    state: "present" as const,
                    mainHead: head,
                    importYaml: MAILER_RECIPE,
                    tierFacts: {
                      corePackage: "LIGHT",
                      services: [
                        ...["app", "api"].map((hostname) => ({
                          hostname,
                          type: "nodejs@22",
                          role: "app" as const,
                          repo: "almanac",
                          setup: hostname,
                          available: false,
                          copies: 1,
                        })),
                        {
                          hostname: "mailer",
                          type: "nodejs@22",
                          role: "unbuildable",
                          available: false,
                          copies: 1,
                        },
                      ],
                    } as const,
                  },
                },
                {
                  kind: "recipe" as const,
                  tier: "production" as const,
                  value: { state: "absent" as const },
                },
              ]),
          {
            kind: "releases",
            value: withProduction
              ? [
                  {
                    tag: "v0.1.4",
                    sha: head,
                    entries: [
                      { service: "app", sha: head },
                      { service: "api", sha: head },
                    ],
                    by: "ada",
                    at: "2026-12-13T12:21:00.000Z",
                    state: "approved",
                    reason: null,
                    rollbackOf: null,
                    effects: [],
                    tags: [],
                  },
                ]
              : [],
          },
        ]),
        projectFixtureBaseline(
          `hq:${projectFixtureOrg}:hq-mate-parts`,
          mates.map((mate) => ({
            family: "mateParts",
            id: mate,
            revision: { kind: "hq", incarnation: "fixture", revision: 1 },
            value: { everSignedIn: {} },
          })),
        ),
        // What runs for each Mate is its `mate-detail`'s (wire 8).
        ...mates.map((mate) =>
          projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mate-detail:${mate}/${id}`, [
            {
              family: "hqMateDetail",
              id: mate,
              revision: { kind: "hq", incarnation: "fixture", revision: 1 },
              value: {
                parts: { everSignedIn: {}, runs: { at: liveAt, runs: runs[mate] ?? [] } },
                inventory: { work: null },
                health: null,
                stage: null,
              },
            },
          ]),
        ),
        ...mates.flatMap((mate) => overviewMateActivity(mate, "Hourly forecast", "Merged.", 3)),
      ],
    },
    [
      ...mates.map((mate) => overviewCandidate(mate, mateName(mate), id, name)),
      ...(withProduction
        ? [
            overviewStop(
              prod,
              "Production",
              "production",
              ["almanac.example.com"],
              "ACTIVE",
              id,
              name,
            ),
          ]
        : []),
      ...(withStage
        ? [
            overviewStop(
              stage,
              "Stage",
              "stage",
              ["app-616b-3000.prg1.zerops.app"],
              "ACTIVE",
              id,
              name,
            ),
          ]
        : []),
      ...stages.map(([projectId, stageName]) =>
        overviewStop(
          projectId,
          stageName,
          "stage",
          [`app-${stageName.toLowerCase()}-3000.prg1.zerops.app`],
          "ACTIVE",
          id,
          name,
        ),
      ),
    ],
    {},
    withProduction
      ? {
          ...noOpenRelease,
          release: {
            ...noOpenRelease.release,
            candidate: head,
            carries: ["c:23", "c:26", "c:27"],
            gate: "open",
            reason: null,
            tag: "v0.1.5",
          },
          live: { tag: "v0.1.4", at: "2026-12-13T12:21:00.000Z" },
        }
      : {
          ...noOpenRelease,
          release: {
            ...noOpenRelease.release,
            candidate: head,
            carries: waiting.map(({ change }) => `c:${String(change)}`),
            gate: "closed",
            reason: "first-setup",
            tag: "v0.1.0",
          },
        },
    // What the next release carries, each change by the Mate that made it: its row's faces.
    (withProduction ? NEXT_CHANGES : waiting).map(({ change, title }, index) => ({
      task: null,
      change,
      title,
      state: "merged",
      standing: null,
      ask: null,
      mine: true,
      holder: null,
      mate: withProduction && variant === "mates" && index % 2 === 1 ? wren : lark,
      conversations: [],
      busy: [],
      failed: [],
      stands: null,
    })),
  );
}

/** Almanac's Stage recipe with `mailer`, which HQ cannot build: its code is in no repository of the project. */
const MAILER_RECIPE = `services:
${["app", "api"]
  .map(
    (service) => `  - hostname: ${service}
    type: nodejs@22
    buildFromGit: https://hq.example.test/git/${projectFixtureOrg}/almanac/almanac.git
    zeropsSetup: ${service}
`,
  )
  .join("")}  - hostname: mailer
    type: nodejs@22
    buildFromGit: https://git.example.test/studio/mailer
`;
const MAILER_UNBUILDABLE = {
  hostname: "mailer",
  why: "foreign_build",
  address: "https://git.example.test/studio/mailer",
};

/** Demo's newest creation as HQ carries it: made without `mailer`, from the recipe at `recipe`. */
const creation = (recipe: string): HqNavigationJob => ({
  id: "1023",
  kind: "delta",
  service: null,
  sha: null,
  state: "live",
  cause: "merge",
  ref: null,
  reason:
    "HQ cannot build mailer (https://git.example.test/studio/mailer); a runtime HQ deploys needs this application's repository and a setup",
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: minutesAgo(12),
  endedAt: minutesAgo(11),
  supersededBy: null,
  services: ["api"],
  unbuildable: [MAILER_UNBUILDABLE],
  recipe,
});

const DEMO_RUNS = ["app", "api"].map((hostname) => ({
  serviceId: `almanac-demo-${hostname}`,
  hostname,
  deployment: knownProjectFixture({
    kind: "running" as const,
    activatedAt: liveAt,
    version: { ...version, name: "v0.1.4", label: "v0.1.4" },
  }),
}));

const mailerRefused = (
  jobs: ReadonlyArray<HqNavigationJob>,
  roleCode?: "OWNER" | "READ_ONLY",
  demoHeld?: boolean,
): EvidenceFixture<HomeProps> => {
  const fixture = almanac("stages", jobs, roleCode, demoHeld);
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      atomSeeds: {
        ...fixture.evidence.atomSeeds,
        stopServices: { "almanac-demo": { ...live, services: DEMO_RUNS } },
      },
      refusals: {
        "add-service": {
          code: "conflict",
          reason: "service_not_buildable",
          services: [MAILER_UNBUILDABLE],
        },
        "update-stage": {
          code: "conflict",
          reason: "change_half_merged",
          change: 41,
          needs: ["MAIL_FROM"],
        },
      },
    },
  };
};

/**
 * The two Stages while Demo cannot take something: made without `mailer` as the setup files stand,
 * after they changed, and as a reader sees it; and its Update held by the half merged change #41.
 */
export const projectHomeStageRefused = {
  same: mailerRefused([creation(ALMANAC_HEAD)]),
  changed: mailerRefused([creation("beefed1".padEnd(40, "0"))]),
  reader: mailerRefused([creation(ALMANAC_HEAD)], "READ_ONLY"),
  held: mailerRefused([creation(ALMANAC_HEAD)], "OWNER", true),
};

/** Demo's Update as HQ took it: rollout 512, which the application lists as `listed`. */
const demoUpdated = (
  listed: Pick<HqNavigationRollout, "planned" | "note">,
): EvidenceFixture<HomeProps> => {
  const fixture = almanac("stages", [], "OWNER", false, [{ id: "512", ...listed }]);
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      answers: {
        "update-stage": { deploys: { jobs: [], note: null, planned: false, rollout: "512" } },
      },
    },
  };
};

/** Demo once its Update is taken: waiting to be planned, and planned without a stopped service. */
export const projectHomeStageUpdated = {
  waits: demoUpdated({
    planned: false,
    note: "HQ could not submit the deploys now (upstream); HQ submits them later",
  }),
  left: demoUpdated({
    planned: true,
    note: "HQ could not stop api: this service cannot be stopped",
  }),
};

/** Demo's page while its api's deploy waits for Zerops, which does not answer. */
export const projectHomeStageQueued = mailerRefused([
  {
    ...creation(ALMANAC_HEAD),
    id: "1031",
    kind: "deploy",
    service: "api",
    sha: ALMANAC_HEAD,
    state: "queued",
    reason: "Zerops or Mate's Git is not answering; it is tried again.",
    endedAt: null,
    services: [],
    unbuildable: [],
  },
  creation(ALMANAC_HEAD),
]);

/** The project page with two Stages, qa and demo (the `stages` proposal). */
export const projectHomeStages = almanac("stages");

/** Those two Stages and a third, Beta, HQ still brings up: its row says it is being created and how far. */
export const projectHomeStagesCreating = almanac("stages-creating");

export const projectHomeFixtures = {
  "names-stage": almanac("stage"),
  "names-mate": almanac("mate"),
  "names-mates": almanac("mates"),
  "service-failed": almanac("service-failed"),
  "names-first": almanac("first"),
  "names-first-many": almanac("first-many"),
  "overview-kettle": kettle({}),
  ...automationStates("overview", {}),
  ...automationStates("automation", { tab: "automation" }),
  // A source's form, the Automation page's next level: the schedules, and Slack while the
  // organization has it no longer connected, which the form connects first.
  "automation-form": kettle(
    { tab: "automation", source: "schedule" },
    false,
    noOpenRelease,
    undefined,
    undefined,
    [],
    "running",
  ),
  "automation-form-github": kettle(
    { tab: "automation", source: "github" },
    false,
    noOpenRelease,
    undefined,
    undefined,
    [],
    "nomates",
  ),
  "automation-slack-missing": kettle(
    { tab: "automation", source: "slack" },
    false,
    noOpenRelease,
    undefined,
    undefined,
    [],
    "lost",
  ),
  // The Board's own sample: its page's card counts what the Board draws (Project Board, O-backlog).
  "overview-board": {
    ...kettle({}),
    props: { groupId: "postcards", search: {} },
    evidence: projectBoardFixtures["O-backlog"].evidence,
  } satisfies EvidenceFixture<HomeProps>,
  "overview-unpriced": unpricedTokens(kettle({})),
  "overview-unpriced-only": unpricedTokens(
    kettle({}, false, noOpenRelease, undefined, { production: 0, mate: 0 }),
  ),
  "overview-harbor": stoppedOverview(),
  // Its Production's runtime is being deleted outside Mate: no state is said, never healthy.
  "overview-harbor-deleting": stoppedOverview({}, "DELETING"),
  // Finch's settings in a project whose current Mate is otherwise Juno, the viewer's own.
  "mate-harbor": stoppedOverview({ tab: "mates", mate: "harbor-finch" }),
  "mate-harbor-tools": stoppedOverview({ tab: "mates", mate: "harbor-finch", sub: "agents" }),
  "mate-harbor-settings": stoppedOverview({
    tab: "mates",
    mate: "harbor-finch",
    sub: "settings",
  }),
  // Its Stage's setup failed: the card stands under the step, with its Dismiss.
  "overview-setup": kettle({}, false, noOpenRelease, stageSetupFailed),
  "place-kettle": kettle({ tab: "places", place: production }),
  "place-kettle-settings": kettle({ tab: "places", place: production, sub: "settings" }),
  "access-kettle": kettle({ tab: "access" }),
  "code-kettle": kettle({ tab: "code", repo: "weather" }),
  "setup-kettle": kettle({ tab: "code", repo: "group" }),
  "links-kettle": kettle({ tab: "links" }),
  "settings-kettle": kettle({ tab: "settings" }),
};

/** Kettle's page as each read lands: all held at once, a cold load, a slow one. */
export const projectLoadFixtures = {
  held: kettleReleasing(),
  cold: arriving(kettleReleasing(), COLD),
  slow: arriving(kettleReleasing(), SLOW),
  "access-cold": arriving(kettleReleasing({ tab: "access" }), COLD),
};

/**
 * Kettle's designs as HQ's navigation tells them (`designs:<appId>`): `count` in all, the five
 * touched last first. Each its own branch's commit, one merged into main by a squash with no
 * hands; a long name. Booking places its pages: Home on top, Book and its phone page, whose name
 * sorts first, under it; the others leave theirs to flow. HQ's Git browser answers their files.
 */
const KETTLE_DESIGNS = (() => {
  const files = (path: string) => PANEL_DESIGN_FILES[path]!;
  const text = (file: string, body: string): [string, DesignText] => [
    file,
    { file, revision: `${file}@1`, text: body },
  ];
  const named = (from: string, title: string) =>
    new Map([...files(from), text("design.json", JSON.stringify({ name: title }))]);
  const checkout = files("app/design/checkout");
  const booking = new Map([
    text(
      "design.json",
      JSON.stringify({
        name: "Booking",
        places: {
          "home.html": { x: 0, y: 0 },
          "book.html": { x: 0, y: 1100 },
          "book-phone.html": { x: 1560, y: 1100 },
        },
      }),
    ),
    text("theme.css", checkout.get("theme.css")!.text),
    text("parts/button.html", checkout.get("parts/button.html")!.text),
    text("home.html", checkout.get("home.html")!.text),
    text("book.html", checkout.get("cart.html")!.text),
    text("book-phone.html", checkout.get("pay-phone.html")!.text),
  ]);
  const ana = { kind: "person", id: "ana", name: "Ana" } as const;
  const ben = { kind: "person", id: "ben", name: "Ben" } as const;
  const juno = { kind: "mate", id: amos, name: "Juno" } as const;
  return [
    { name: "checkout", at: 12, by: [ana, juno], files: checkout },
    { name: "booking", at: 55, by: [ben], files: booking },
    { name: "onboarding", at: 60 * 3, by: [juno], files: files("app/design/onboarding") },
    {
      name: "journal",
      at: 60 * 26,
      by: [ana],
      files: named(
        "app/design/onboarding",
        "Journal: the winter brewing guide for every café we sell to",
      ),
    },
    {
      name: "pricing",
      at: 60 * 24 * 9,
      // Merged by a squash on GitHub: no hands, only when.
      by: [],
      files: files("app/design/pricing"),
      merged: true,
    },
  ].map((design, index) => ({
    ...design,
    sha: String(index + 1).repeat(40),
    merged: design.merged ?? false,
  }));
})();

/** Navigation's `designs:<appId>` of Kettle: `count` designs, the first `shown` of them its newest. */
function kettleDesigns(count: number, shown: number): ReadonlyArray<Commit> {
  const recent = KETTLE_DESIGNS.slice(0, shown);
  return [
    projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-app-designs`, [
      {
        family: "hqAppDesigns",
        id: appId,
        revision: { kind: "hq", incarnation: "fixture", revision: 1 },
        value: {
          id: appId,
          count,
          recent: recent.map(({ name, files, at, by, merged, sha }) => ({
            name,
            title: JSON.parse(files.get("design.json")!.text).name as string,
            at: minutesAgo(at),
            by,
            merged,
            sha,
          })),
        },
      },
    ]),
    ...recent.flatMap(({ name, sha, files }) =>
      designReadsIn(projectFixtureOrg, appId, name, sha, files),
    ),
  ];
}

/** Kettle's page with what HQ says of its designs added to what it holds. */
function withCommits(
  fixture: EvidenceFixture<HomeProps>,
  commits: ReadonlyArray<Commit>,
): EvidenceFixture<HomeProps> {
  const { account } = fixture.evidence;
  if (account === undefined) return fixture;
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      account: { ...account, commits: [...account.commits, ...commits] },
    },
  };
}

/** HQ away: nothing of HQ's ever comes, the rest of the page's reads do. */
function hqAway(fixture: EvidenceFixture<HomeProps>): EvidenceFixture<HomeProps> {
  const { account } = fixture.evidence;
  if (account === undefined) return fixture;
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      account: {
        ...account,
        commits: account.commits.filter(
          (commit) => !("scope" in commit && commit.scope.startsWith("hq:")),
        ),
      },
    },
  };
}

/** Kettle's page with its designs: how many, how they come, and when HQ has not read them yet. */
export const projectDesignsFixtures = {
  one: withCommits(kettle({}), kettleDesigns(1, 1)),
  three: withCommits(kettle({}), kettleDesigns(3, 3)),
  five: withCommits(kettle({}), kettleDesigns(5, 5)),
  many: withCommits(kettle({}), kettleDesigns(200, 5)),
  none: withCommits(kettle({}), kettleDesigns(0, 0)),
  // HQ has not read the project's designs yet: its key is absent, the page stands without them.
  unread: kettle({}),
  // ...until its first read ends, 4 s after the page opened: they come in alone.
  "unread-then": (() => {
    const fixture = kettle({});
    return {
      ...fixture,
      evidence: { ...fixture.evidence, arrivals: [{ atMs: 4000, commits: kettleDesigns(5, 5) }] },
    };
  })(),
  slow: arriving(withCommits(kettle({}), kettleDesigns(5, 5)), {
    ...SLOW,
    head: 5000,
    mates: 5000,
  }),
  away: hqAway(withCommits(kettle({}), kettleDesigns(5, 5))),
};
