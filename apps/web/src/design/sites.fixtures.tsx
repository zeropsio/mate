import type {
  FlowPullRequest,
  GroupFlowStop,
  ZeropsPublicRoute,
} from "@t3tools/client-runtime/zerops";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import { acceptingPreviewBuild } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import {
  runVersionLiterals,
  sitesCopyLiterals,
  sitesDraftLiterals,
  sitesReleaseInFlight,
  sitesStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import {
  EnvironmentId,
  HqEnvironmentId,
  ProjectId,
  ZeropsUserId,
  type ZeropsLease,
  type ZeropsStateEnvelope,
  type ZeropsVersionRun,
} from "@t3tools/contracts";
import type { HqChange, HqPreview } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type {
  ChipMenuModel,
  ChipMenuStop,
  ProductionChip,
} from "~/components/zerops/SidebarProductionChip.logic";
import {
  ApplicationSitesPanel,
  SitesPanel,
  type SitesMate,
} from "~/components/zerops/SidebarProjectSites";
import type { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import { projectPageFixtures } from "./project-page.fixtures";
import { minutesAgo } from "./time.fixtures";

const route = (service: string, host: string, port = 80): ZeropsPublicRoute => ({
  service,
  port,
  host,
  url: `https://${host}`,
});

const stop = (over: Partial<ChipMenuStop> & Pick<ChipMenuStop, "name">): ChipMenuStop => ({
  projectId: `p-${over.name}`,
  version: undefined,
  dot: "ok",
  word: "Running",
  tone: "muted",
  note: undefined,
  fix: undefined,
  routes: [],
  ...over,
});

function mate(
  app: string,
  name: string,
  [tint, shape]: readonly [SitesMate["tint"], SitesMate["shape"]],
  over: {
    readonly owner?: string;
    readonly routes?: ReadonlyArray<ZeropsPublicRoute> | undefined;
    readonly hostnames?: ReadonlyArray<string>;
    readonly pools?: ReadonlyArray<string>;
  } = {},
): SitesMate {
  const id = `${app}-${name.toLowerCase()}`;
  return {
    candidate: {
      key: `${id}:zcp`,
      project: {
        id,
        name,
        status: "ACTIVE",
        tagList: ["mate"],
        hq: { appId: app, appName: app, kind: "mate", mate: { face: "" } },
      },
      group: "connected",
      environmentId: EnvironmentId.make(`env-${id}`),
      service: { id: "zcp", name: "zcp", status: "ACTIVE" },
      ...(over.routes === undefined ? {} : { routes: over.routes }),
      ...(over.hostnames === undefined
        ? {}
        : {
            services: {
              hostnames: over.hostnames,
              ...(over.pools === undefined ? {} : { pools: over.pools }),
            },
          }),
    },
    tint,
    shape,
    mine: over.owner === undefined,
    threadKey: undefined,
    name,
    owner:
      over.owner === undefined
        ? undefined
        : {
            name: over.owner,
            called: over.owner,
            initials: over.owner.slice(0, 1),
            avatarUrl: null,
            isViewer: false,
          },
  };
}

type SitesProps = ComponentProps<typeof SitesPanel>;
type SitesFixture = EvidenceFixture<ComponentProps<typeof ZeropsReviewProvider>>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;

const ORG = "sites-fixture";

const viewer: FlowEvidence["viewer"] = {
  user: { id: ZeropsUserId.make("sites-viewer"), email: "reviewer@example.com" },
  activeOrganization: null,
};
const ignore = () => {};

function fixture(
  groupId: string,
  projectName: string,
  {
    production,
    stages,
    mates = [],
    line,
    answering,
    stageMerge,
    productionTime,
    connectedPlaces = false,
  }: Partial<Pick<SitesProps, "production" | "stages" | "mates" | "line" | "answering">> & {
    readonly stageMerge?: NonNullable<SitesProps["application"]["flow"]>["merged"][number];
    readonly productionTime?: string;
    readonly connectedPlaces?: boolean;
  },
  evidence?: Partial<FlowEvidence>,
): SitesFixture {
  const props: ComponentProps<typeof ApplicationSitesPanel> = {
    answering,
    focusSection: undefined,
    groupId,
    line,
    mates,
    onAskToFix: ignore,
    onClose: ignore,
    onOpenStop: () => ignore,
    onQuery: ignore,
    panelMates: mates,
    production,
    projectName,
    query: "",
    stages,
  };
  const stopRead = (place: ChipMenuStop, sha?: string): GroupFlowStop => ({
    id: place.environmentId ?? place.projectId ?? place.name,
    name: place.name,
    state: place.empty ? "empty" : "deployed",
    version:
      sha === undefined && place.version === undefined
        ? undefined
        : {
            name: place.version,
            commit: sha?.slice(0, 7),
            sha,
            taggedBy: undefined,
            label: place.version,
          },
    source: undefined,
    addresses: place.routes,
    ...(place.git === undefined ? {} : { git: place.git.delivery }),
  });
  const live = production?.(0).stops[0];
  const application: SitesProps["application"] = {
    groupName: projectName,
    groupRead: "known",
    groupFlow: {
      mates: mates.map(({ name, candidate }) => ({
        projectId: candidate.project.id,
        name,
        previews: [],
        waiting: false,
        talked: false,
      })),
      production:
        live === undefined
          ? { kind: "absent" }
          : live.outside
            ? { kind: "outside", address: live.routes[0]?.url ?? null }
            : { kind: "live", stop: stopRead(live), line: "" },
      stages: (stages?.(0).stops ?? []).map((stage) => stopRead(stage, stageMerge?.mergeCommitSha)),
    },
    flow: {
      environments: (stages?.(0).stops ?? []).flatMap(({ environmentId, projectId }) =>
        environmentId === undefined || projectId === undefined
          ? []
          : [
              {
                id: HqEnvironmentId.make(environmentId),
                target: { kind: "zerops" as const, projectId: ProjectId.make(projectId) },
              },
            ],
      ),
      merged: stageMerge === undefined ? [] : [stageMerge],
    },
    productionSince: productionTime,
  };
  return {
    kind: "evidence",
    props: {
      children: connectedPlaces ? (
        <ApplicationSitesPanel {...props} />
      ) : (
        <SitesPanel {...props} application={application} />
      ),
    },
    evidence: {
      viewer,
      ...evidence,
      atomSeeds: {
        ...evidence?.atomSeeds,
        ...(connectedPlaces
          ? {}
          : {
              candidates: {
                state: "known",
                asOf: { ordinal: 1, atMs: 0 },
                coverage: "complete",
                freshness: { kind: "live" },
                value: mates.map(({ candidate: { services, ...candidate } }) => ({
                  ...candidate,
                  presence: "known",
                  ...(services === undefined
                    ? {}
                    : {
                        services: {
                          ...services,
                          pools: services.pools ?? [],
                          deployedAt: undefined,
                          deployable: [],
                          statuses: [],
                        },
                      }),
                })),
              },
            }),
      },
    },
  };
}

const previewStep = acceptingPreviewBuild.steps[0];
const VERSION_ENVIRONMENT = EnvironmentId.make("env-sprig-wren");
const VERSION_AT = sitesStandingLiterals.version.change.updatedAt;
const VERSION_REPO = {
  name: runVersionLiterals.change.repo,
  url: "https://hq.example/git/team/sprig/web.git",
  mainHead: null,
  updatedAt: VERSION_AT,
};

function versionServices(previewPart: string): ZeropsStateEnvelope["services"] {
  return [
    {
      status: "ACTIVE",
      bootstrapped: true,
      hostname: "dev",
      typeVersion: "swarm@1",
      runtimeClass: "pool",
      stages: [{ hostname: previewPart }],
    },
    {
      status: "ACTIVE",
      bootstrapped: true,
      hostname: previewPart,
      typeVersion: "bun@1.3",
      runtimeClass: "dynamic",
    },
  ];
}

// The copy feed pairs the workspace and stage. HQ reports the version on that stage.
const copyId = encodeURIComponent(JSON.stringify([VERSION_ENVIRONMENT, {}]));
const STAGE = { id: "p-stage", name: "stage", host: "stage.sprig.example" };
const STAGE_CHANGE = {
  ...sitesDraftLiterals.change,
  number: 11,
  title: "Show notes by tag",
  state: "merged",
  standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
  mergedSha: "a41c09e0123456789abcdef0123456789abcdef0",
  mergedAt: new Date(2026, 11, 1, 14, 2).toISOString(),
} satisfies HqChange;
const PRODUCTION = { id: "p-production", name: "production", host: "sprig.example" };
const zeropsRevision = { kind: "zerops", version: 1 } as const;
const hqRevision = { kind: "hq", incarnation: "fixture", revision: 1 } as const;
const allDrafts = [
  sitesDraftLiterals.change,
  {
    ...sitesDraftLiterals.change,
    number: 9,
    branch: "feature/filter",
    title: "Filter the results",
  },
  {
    ...sitesDraftLiterals.change,
    number: 10,
    branch: "feature/quick-add",
    title: "Add a shortcut",
  },
];
const draftLeases = allDrafts.map((draft, index): ZeropsLease => ({
  ...sitesCopyLiterals.running[0]!,
  alias: `dev-${index + 1}`,
  branch: draft.branch,
  devServers: [
    {
      name: "web",
      url: `https://draft-${draft.number}.sprig.example`,
      status: "running",
      readAt: VERSION_AT,
    },
  ],
}));

function zeropsBaseline(
  scope: "projects" | "services" | "routings",
  rows: Baseline["rows"],
): Baseline {
  return {
    kind: "baseline-commit",
    scope: `zerops:${ORG}:${scope}`,
    generation: 0,
    via: "zerops-realtime",
    members: rows.map(({ id }) => id),
    rows,
  };
}

function liveCopies(copyId: string): ReadonlyArray<Commit> {
  const key = `mate:mateCopies-${copyId}:mateCopies` as const;
  const now = Date.parse(VERSION_AT);
  return [
    { kind: "stream", key, now, event: { kind: "demand", demanded: true } },
    { kind: "stream", key, now, event: { kind: "attempt" } },
    { kind: "stream", key, now, event: { kind: "handshake" } },
    { kind: "stream", key, now, event: { kind: "baseline-committed" } },
  ];
}

function workspaceWithEmptyPreview(): SitesFixture {
  const dev = route("appdev", "appdev-folio.example");
  const stage = route("appstage", "appstage-folio.example");
  const row = mate("folio", "Rowan", ["sky", "pick"], {
    routes: [dev, stage],
    hostnames: [dev.service, stage.service],
  });
  const {
    project: { id: projectId },
    environmentId,
  } = row.candidate;
  const copiesKey = encodeURIComponent(JSON.stringify([environmentId, {}]));
  return fixture(
    "folio",
    "Folio",
    { mates: [row], answering: true },
    {
      atomSeeds: {
        mates: new Map([
          [
            environmentId!,
            {
              serviceId: "zcp",
              projectId,
              name: row.name,
              tint: row.tint,
              shape: row.shape,
              project: "Folio",
              groupId: "folio",
              projectUrl: "https://app.zerops.io/project/folio-rowan",
              connected: true,
            },
          ],
        ]),
      },
      account: {
        orgId: ORG,
        commits: [
          zeropsBaseline("projects", [
            {
              family: "project",
              id: projectId,
              value: { ...row.candidate.project, clientId: ORG },
              revision: zeropsRevision,
            },
          ]),
          zeropsBaseline("services", [
            {
              family: "service",
              id: "folio-dev",
              value: { id: "folio-dev", name: dev.service, projectId, status: "ACTIVE" },
              revision: zeropsRevision,
            },
            {
              family: "service",
              id: "folio-stage",
              value: {
                id: "folio-stage",
                name: stage.service,
                projectId,
                status: "READY_TO_DEPLOY",
              },
              revision: zeropsRevision,
            },
          ]),
          {
            kind: "baseline-commit",
            scope: `mate:mateCopies-${copiesKey}:mateCopies`,
            generation: 0,
            via: "mate-direct",
            members: [copiesKey],
            rows: [
              {
                family: "mateCopies",
                id: copiesKey,
                value: {
                  snapshot: {
                    devServices: [
                      {
                        hostname: dev.service,
                        branch: "main",
                        devServers: [
                          { name: "app", status: "running", url: dev.url, readAt: VERSION_AT },
                        ],
                      },
                    ],
                  },
                  observedAtMs: Date.parse(VERSION_AT),
                },
                revision: { kind: "mate-link", sequence: 1 },
              },
            ],
          },
        ],
      },
    },
  );
}

function versionFixture(
  {
    preview,
    change,
    related = [],
  }: {
    readonly preview?: HqPreview;
    readonly change: HqNavigationChange;
    readonly related?: ReadonlyArray<HqNavigationChange>;
  },
  leases: ReadonlyArray<ZeropsLease>,
  {
    includeProduction = false,
    outsideProduction = false,
    activeVersionId,
    runs,
    listAllDrafts = false,
    routesUnread = false,
    colleagues = [],
  }: {
    readonly includeProduction?: boolean;
    readonly outsideProduction?: boolean;
    readonly activeVersionId?: string | undefined;
    readonly runs?: ReadonlyArray<ZeropsVersionRun>;
    readonly listAllDrafts?: boolean;
    readonly routesUnread?: boolean;
    readonly colleagues?: ReadonlyArray<SitesMate>;
  } = {},
): SitesFixture {
  const appPlaces = includeProduction ? [STAGE, PRODUCTION] : [STAGE];
  const previewPart = preview?.part ?? "web";
  const versionMate = mate("sprig", "Wren", ["olive", "clover"], {
    routes: [route(previewPart, "preview.sprig.example")],
    hostnames: ["dev", previewPart],
    pools: ["dev"],
  });
  const { routes: _routes, ...candidateReading } = versionMate.candidate;
  const { project } = versionMate.candidate;
  const projects = [
    project,
    ...appPlaces.map(({ id, name }) => ({ id, name, status: "ACTIVE", tagList: [] })),
  ];
  const services = activeVersionId === undefined ? appPlaces : projects;
  const runMetadata = runVersionLiterals.change;
  const link = { appId: runMetadata.appId, repo: change.repo, number: change.number };
  const version =
    change.acceptedVersion == null
      ? null
      : {
          ...runVersionLiterals.version,
          ...change.acceptedVersion,
          builtTree: runs === undefined ? null : runVersionLiterals.version.builtTree,
          snapshot: runs === undefined ? null : runVersionLiterals.version.snapshot,
        };
  const metadata = [
    ...(preview?.kind !== "version" || version === null
      ? []
      : [
          {
            owner: JSON.stringify({ link }),
            change: {
              ...runMetadata,
              ...change,
              head: version.head,
              acceptedVersion: version,
              versions: [version],
            },
          },
        ]),
    ...(runs === undefined
      ? []
      : [
          {
            owner: JSON.stringify({
              link,
              snapshot: { version: runVersionLiterals.version.number },
            }),
            change: runMetadata,
          },
        ]),
  ].map(({ owner, change }): Baseline => {
    const id = JSON.stringify([ORG, owner]);
    return {
      kind: "baseline-commit",
      scope: `hq:${ORG}:hq-change-metadata:${owner}`,
      generation: 0,
      via: "hq-stream",
      members: [id],
      rows: [
        {
          family: "hqChangeMetadata",
          id,
          value: {
            change,
            review: {
              mergeBase: null,
              files: null,
              filesTruncated: false,
              conflictPaths: [],
              commits: null,
              commitsTruncated: false,
            },
          },
          revision: hqRevision,
        },
      ],
    };
  });
  return fixture(
    "sprig",
    "Sprig",
    {
      mates: [
        ...colleagues,
        routesUnread ? { ...versionMate, candidate: candidateReading } : versionMate,
      ],
      answering: listAllDrafts,
      stageMerge: {
        kind: "code",
        title: STAGE_CHANGE.title,
        mergeCommitSha: STAGE_CHANGE.mergedSha,
        mergedAt: STAGE_CHANGE.mergedAt,
      } satisfies Pick<FlowPullRequest, "kind" | "title" | "mergeCommitSha" | "mergedAt">,
      productionTime: new Date(2026, 11, 1, 8, 15).toISOString(),
      stages: () => ({
        stops: [
          stop({
            name: STAGE.name,
            projectId: STAGE.id,
            environmentId: "env-sprig-stage",
            routes: [route("web", STAGE.host)],
          }),
        ],
      }),
      ...(includeProduction || outsideProduction
        ? {
            production: () => ({
              stops: [
                stop({
                  name: PRODUCTION.name,
                  ...(outsideProduction
                    ? { projectId: undefined, outside: true, dot: "off" }
                    : { projectId: PRODUCTION.id, version: "v1.4.0" }),
                  routes: [route("web", PRODUCTION.host)],
                }),
              ],
            }),
          }
        : {}),
    },
    {
      atomSeeds: {
        mates: new Map([
          [
            VERSION_ENVIRONMENT,
            {
              serviceId: "zcp",
              projectId: project.id,
              name: versionMate.name,
              tint: versionMate.tint,
              shape: versionMate.shape,
              project: "Sprig",
              groupId: "sprig",
              projectUrl: "https://app.zerops.io/project/sprig-wren",
              connected: true,
            },
          ],
        ]),
      },
      account: {
        orgId: ORG,
        commits: [
          zeropsBaseline(
            "projects",
            projects.map((project) => ({
              family: "project",
              id: project.id,
              value: { ...project, clientId: ORG },
              revision: zeropsRevision,
            })),
          ),
          zeropsBaseline(
            "services",
            services.map(({ id: projectId }) => {
              const name = projectId === project.id ? previewPart : "web";
              const id = `${projectId}-${name}`;
              const runningVersionId =
                projectId === project.id ? activeVersionId : `${projectId}-deployment`;
              return {
                family: "service",
                id,
                value: {
                  id,
                  name,
                  status: "ACTIVE",
                  projectId,
                  ports: [{ port: 80, scheme: "http" }],
                  ...(runningVersionId === undefined
                    ? {}
                    : {
                        activeAppVersion: { id: runningVersionId, source: "CLI", status: "ACTIVE" },
                      }),
                },
                revision: zeropsRevision,
              };
            }),
          ),
          zeropsBaseline(
            "routings",
            appPlaces.map(({ id: projectId, host }) => ({
              family: "publicRouting",
              id: `${projectId}-routing`,
              value: {
                projectId,
                isEditable: true,
                sslEnabled: true,
                domains: [{ domainName: host, sslStatus: "ACTIVE" }],
                locations: [{ path: "/", port: 80, serviceStackId: `${projectId}-web` }],
              },
              revision: zeropsRevision,
            })),
          ),
          {
            kind: "baseline-commit",
            scope: "hq:sites-fixture:hq-app-detail:sprig",
            generation: 0,
            via: "hq-stream",
            members: ["sprig/repos", "sprig/changes"],
            rows: [
              {
                family: "hqAppDetail",
                id: "sprig/repos",
                value: { kind: "repos", value: [sitesDraftLiterals.repo, VERSION_REPO] },
                revision: hqRevision,
              },
              {
                family: "hqAppDetail",
                id: "sprig/changes",
                value: {
                  kind: "changes",
                  value: [
                    ...(listAllDrafts ? allDrafts : [sitesDraftLiterals.change]),
                    STAGE_CHANGE,
                  ],
                },
                revision: hqRevision,
              },
            ],
          },
          {
            kind: "baseline-commit",
            scope: `mate:mateCopies-${copyId}:mateCopies`,
            generation: 0,
            via: "mate-direct",
            members: [copyId],
            rows: [
              {
                family: "mateCopies",
                id: copyId,
                value: {
                  snapshot: {
                    services: versionServices(previewPart),
                    leases,
                    ...(runs === undefined ? {} : { runs }),
                  },
                  observedAtMs: Date.parse(VERSION_AT),
                },
                revision: { kind: "mate-link", sequence: 1 },
              },
            ],
          },
          ...liveCopies(copyId),
          ...metadata,
          {
            kind: "baseline-commit",
            scope: "hq:sites-fixture:hq-apps",
            generation: 0,
            via: "hq-stream",
            members: ["sprig"],
            rows: [
              {
                family: "hqApp",
                id: "sprig",
                value: {
                  id: "sprig",
                  name: "Sprig",
                  projectIds: [project.id],
                  changes: [change, ...related],
                },
                revision: { kind: "hq", incarnation: "fixture", revision: 1 },
              },
            ],
          },
          {
            kind: "baseline-commit",
            scope: "hq:sites-fixture:hq-placements",
            generation: 0,
            via: "hq-stream",
            members: [project.id],
            rows: [
              {
                family: "placement",
                id: project.id,
                value: {
                  projectId: project.id,
                  name: versionMate.name,
                  appId: "sprig",
                  kind: "mate",
                  mate: {
                    madeBy: null,
                    standupRequestedBy: null,
                    bornAt: VERSION_AT,
                    ...(preview === undefined ? {} : { preview: [preview] }),
                  },
                },
                revision: { kind: "hq", incarnation: "fixture", revision: 1 },
              },
            ],
          },
        ],
      },
    },
  );
}

const DOWN: ProductionChip = { label: "prod", state: "down", version: "v2.3.0" };

/** What the platform runs in the busy production of the release on its way. */
const BUSY_PRODUCTION = "p-acme-production";
const RUNNING: ReadonlyArray<RunningLine> = [
  {
    id: "process-shop",
    service: "shop",
    words: "Building v0.1.61",
    doing: "is building v0.1.61",
    trail: undefined,
    waiting: false,
    behind: undefined,
    since: minutesAgo(3),
    version: "v0.1.61",
    kind: "build",
    versionId: undefined,
    rank: 2,
  },
];

export const sitesFixtures = {
  "place-lines": fixture(
    "tea",
    "Tea",
    {
      connectedPlaces: true,
      production: () => ({ stops: [stop({ name: "production", projectId: "tea-production" })] }),
      stages: () => ({
        stops: [
          stop({ name: "stage", projectId: "tea-stage" }),
          stop({ name: "docs stage", projectId: "tea-docs-stage" }),
        ],
      }),
    },
    projectPageFixtures["once-full"].evidence,
  ),
  releasing: fixture(
    "acme",
    "Acme Shop",
    {
      production: (): ChipMenuModel => ({
        stops: [
          stop({
            name: "production",
            projectId: BUSY_PRODUCTION,
            version: "v0.1.60",
            dot: "spinner",
            word: sitesReleaseInFlight.text,
            routes: [route("shop", "shop.acme.example")],
          }),
        ],
      }),
      mates: [mate("acme", "Juno", ["sky", "pick"], { routes: [] })],
    },
    { running: { [BUSY_PRODUCTION]: RUNNING } },
  ),
  "production-down": fixture("quill", "Quillmark", {
    production: (): ChipMenuModel => ({
      stops: [
        stop({
          name: "production",
          version: "v2.3.0",
          dot: "failed",
          word: "Down",
          tone: "red",
          note: "Down: app failed on the platform. v2.3.0 was the last release.",
          fix: {
            what: "Production is down: app failed on the platform",
            at: undefined,
            error: undefined,
            ask: "Find out why and bring it back.",
          },
          routes: [
            route("app", "quillmark.example.com"),
            route("app", "www.quillmark.example.com"),
            route("api", "api.quillmark.example.com"),
          ],
        }),
      ],
    }),
    stages: (): ChipMenuModel => ({
      stops: [
        stop({
          name: "stage",
          word: "Deployed 3 h ago",
          routes: [route("app", "app-1f3a.prg1.zerops.app")],
        }),
      ],
    }),
    mates: [
      mate("quill", "Nell", ["sky", "pick"], {
        routes: [
          route("appdev", "appdev-2b71-3000.prg1.zerops.app", 3000),
          route("appstage", "appstage-2b71.prg1.zerops.app"),
        ],
        hostnames: ["appdev", "appstage", "db"],
      }),
      mate("quill", "Odo", ["violet", "gem"], {
        owner: "Pia Lund",
        routes: [
          route("apidev", "apidev-77c0-3000.prg1.zerops.app", 3000),
          route("apidev", "apidev-77c0-9000.prg1.zerops.app", 9000),
        ],
      }),
      mate("quill", "Rue", ["amber", "hexagon"], { owner: "Tomas Berg", routes: undefined }),
      mate("quill", "Sef", ["olive", "clover"], { routes: [] }),
    ],
    line: {
      production: { projectId: "p-production", chip: DOWN, coming: undefined, building: false },
      stages: [
        { projectId: "p-stage", name: "stage", coming: undefined, serves: true, building: false },
      ],
    },
  }),
  "release-failed": fixture("lumen", "Lumen Docs", {
    production: () => ({
      stops: [
        stop({
          name: "production",
          version: "v0.9.4",
          dot: "attention",
          word: "Release failed",
          tone: "amber",
          note: "Release v0.9.5 failed deploying web: the build step exited with code 2. v0.9.4 is still serving.",
          routes: [route("web", "docs.lumen.example.org")],
        }),
      ],
    }),
    mates: [
      mate("lumen", "Ivo", ["coral", "pentagon"], {
        routes: [route("webdev", "webdev-4c2e.prg1.zerops.app")],
      }),
    ],
  }),
  "dev-ports": fixture("flip", "Flipbook", {
    mates: [
      mate("flip", "Filip", ["sky", "pick"], {
        routes: [
          route("flipdev", "flipdev-3a9c-5196.prg1.zerops.app", 5196),
          route("flipdev", "flipdev-3a9c-5193.prg1.zerops.app", 5193),
          route("flipdev", "flipdev-3a9c-5195.prg1.zerops.app", 5195),
          route("flipstage", "flipstage-3a9c.prg1.zerops.app"),
        ],
        hostnames: ["flipdev", "flipstage", "db"],
      }),
    ],
  }),
  "workspace-with-empty-preview": workspaceWithEmptyPreview(),
  "stage-coming": fixture("harbor", "Harbor", {
    stages: () => ({
      stops: [stop({ name: "stage", projectId: undefined, dot: "spinner", word: "Setting up" })],
    }),
    mates: [
      mate("harbor", "Juno", ["rose", "flower"], {
        routes: [route("appdev", "appdev-9e10.prg1.zerops.app")],
      }),
    ],
    line: {
      production: undefined,
      stages: [
        {
          projectId: "p-hstage",
          name: "stage",
          coming: { kind: "coming", step: "build" },
          serves: false,
          building: false,
        },
      ],
    },
  }),
  "many-addresses": fixture("atlas", "Atlas Commerce", {
    production: () => ({
      stops: [
        stop({
          name: "production",
          version: "v4.12.0",
          routes: [
            route("storefront", "shop.atlas.example.com"),
            route("storefront", "www.atlas.example.com"),
            route("admin", "admin.atlas.example.com"),
            route("api", "api.atlas.example.com"),
            route("media", "media.atlas.example.com"),
          ],
        }),
      ],
    }),
    stages: () => ({
      stops: [
        stop({
          name: "qa",
          routes: [route("storefront", "qa.atlas.example.app")],
        }),
        stop({
          name: "beta",
          routes: [route("storefront", "beta.atlas.example.app")],
        }),
      ],
    }),
    mates: [
      mate("atlas", "Kit", ["sand", "seal"], {
        routes: [
          route("storefrontdev", "storefrontdev-11aa.prg1.zerops.app"),
          route("storefrontstage", "storefrontstage-11aa.prg1.zerops.app"),
        ],
      }),
      mate("atlas", "Moss", ["slate", "squircle"], {
        owner: "Ines Varga",
        routes: [route("admindev", "admindev-2c3d.prg1.zerops.app")],
      }),
    ],
  }),
  "nothing-deployed": fixture("noola", "Noola", {
    production: () => ({
      stops: [stop({ name: "production", word: "Not released yet", dot: "off", empty: true })],
    }),
    stages: () => ({
      stops: [stop({ name: "stage", word: "Not deployed yet", dot: "off", empty: true })],
    }),
    mates: [
      mate("noola", "Odin", ["amber", "hexagon"], {
        routes: [
          ...["api", "edge", "web"].map((part) =>
            route(`${part}stage`, `${part}stage-5e2b.prg1.zerops.app`),
          ),
          route("mailpit", "mailpit-5e2b-8025.prg1.zerops.app"),
        ],
        hostnames: [
          "noola",
          "mailpit",
          ...["api", "edge", "runner", "web"].flatMap((part) => [`${part}pool`, `${part}stage`]),
        ],
        pools: ["apipool", "edgepool", "runnerpool", "webpool"],
      }),
    ],
  }),
  "no-address": fixture("fern", "Fernway", {
    mates: [mate("fern", "Pip", ["olive", "clover"], { routes: [] })],
  }),
  version: versionFixture(sitesStandingLiterals.version, sitesCopyLiterals.freed),
  "all-sites-with-drafts": versionFixture(sitesStandingLiterals.version, draftLeases, {
    listAllDrafts: true,
  }),
  "D-all": versionFixture(sitesStandingLiterals.version, sitesCopyLiterals.running, {
    includeProduction: true,
    colleagues: [
      mate("sprig", "Finch", ["sky", "pick"], {
        owner: "Dana",
        hostnames: ["appdev", "appstage"],
        routes: [
          route("appdev", "appdev-finch.sprig.example"),
          route("appstage", "appstage-finch.sprig.example"),
        ],
      }),
    ],
  }),
  "D-outside": versionFixture(sitesStandingLiterals.version, sitesCopyLiterals.running, {
    outsideProduction: true,
  }),
  "D-unread-routes": versionFixture(sitesStandingLiterals.version, sitesCopyLiterals.running, {
    routesUnread: true,
  }),
  "D-freed": versionFixture(sitesStandingLiterals.version, sitesCopyLiterals.freed, {
    includeProduction: true,
  }),
  "D-unsaved": versionFixture(sitesStandingLiterals.version, sitesCopyLiterals.unsaved, {
    includeProduction: true,
  }),
  "D-birth": versionFixture(sitesStandingLiterals.birth, sitesCopyLiterals.freed, {
    includeProduction: true,
  }),
  "D-unknown": versionFixture(
    { change: sitesStandingLiterals.unknown.change },
    sitesCopyLiterals.freed,
    {
      includeProduction: true,
    },
  ),
  "D-work": versionFixture(sitesStandingLiterals.work, sitesCopyLiterals.running, {
    includeProduction: true,
  }),
  "D-work-building": versionFixture(
    {
      ...sitesStandingLiterals.workBuilding,
      preview: { ...sitesStandingLiterals.workBuilding.preview, part: previewStep.part },
      change: {
        ...sitesStandingLiterals.workBuilding.change,
        previewBuild: {
          ...sitesStandingLiterals.workBuilding.change.previewBuild,
          steps: acceptingPreviewBuild.steps,
        },
      },
    },
    sitesCopyLiterals.running,
    { includeProduction: true },
  ),
  "D-unpassed": versionFixture(
    {
      ...sitesStandingLiterals.unpassed,
      change: {
        ...sitesStandingLiterals.unpassed.change,
        previewBuild: {
          ...sitesStandingLiterals.unpassed.change.previewBuild,
          parts: sitesStandingLiterals.unpassed.change.previewBuild.parts.map((part) => ({
            ...part,
            reason: "The address returned HTTP 503",
          })),
        },
      },
    },
    sitesCopyLiterals.freed,
    {
      includeProduction: true,
      activeVersionId: sitesStandingLiterals.unpassed.change.previewBuild.parts[0]?.appVersionId,
    },
  ),
  "D-stopped": versionFixture(
    {
      preview: sitesStandingLiterals.unpassed.preview,
      change: {
        ...sitesStandingLiterals.building.change,
        previewBuild: { ...sitesStandingLiterals.building.change.previewBuild, state: "stopped" },
      },
    },
    sitesCopyLiterals.freed,
    { includeProduction: true, activeVersionId: "unconfirmed-deploy" },
  ),
  "D-rebuilt": versionFixture(sitesStandingLiterals.rebuilt, sitesCopyLiterals.freed, {
    includeProduction: true,
  }),
  "D-building": versionFixture(
    {
      ...sitesStandingLiterals.building,
      preview: { ...sitesStandingLiterals.building.preview, part: previewStep.part },
      change: {
        ...sitesStandingLiterals.building.change,
        acceptedVersion: {
          ...sitesStandingLiterals.building.change.acceptedVersion,
          title: "Layout",
        },
        previewBuild: {
          ...sitesStandingLiterals.building.change.previewBuild,
          steps: [
            { ...previewStep, state: "passed" },
            { ...previewStep, phase: "deploy" },
          ],
        },
      },
    },
    sitesCopyLiterals.running,
    { includeProduction: true },
  ),
  "D-queued": versionFixture(
    {
      ...sitesStandingLiterals.building,
      change: {
        ...sitesStandingLiterals.building.change,
        previewBuild: {
          ...sitesStandingLiterals.building.change.previewBuild,
          state: "queued",
          wait: "offline",
          steps: [],
        },
      },
    },
    sitesCopyLiterals.running,
    { includeProduction: true },
  ),
  "D-rebuilding": versionFixture(
    {
      ...sitesStandingLiterals.rebuilt,
      preview: { ...sitesStandingLiterals.rebuilt.preview, part: previewStep.part },
      change: {
        ...sitesStandingLiterals.rebuilt.change,
        previewBuild: {
          ...sitesStandingLiterals.rebuilt.change.previewBuild,
          state: "building",
          steps: acceptingPreviewBuild.steps,
        },
      },
    },
    sitesCopyLiterals.freed,
    { includeProduction: true },
  ),
  "D-running": versionFixture(
    { preview: sitesStandingLiterals.version.preview, change: runVersionLiterals.change },
    sitesCopyLiterals.freed,
    { includeProduction: true, runs: [runVersionLiterals.running] },
  ),
  "D-without": versionFixture(sitesStandingLiterals.without, sitesCopyLiterals.freed, {
    includeProduction: true,
  }),
};
