import type { ZeropsPublicRoute } from "@t3tools/client-runtime/zerops";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import {
  EnvironmentId,
  ZeropsUserId,
  type ZeropsLease,
  type ZeropsStateEnvelope,
} from "@t3tools/contracts";
import type { HqChange, HqPreview, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type {
  ChipMenuModel,
  ChipMenuStop,
  ProductionChip,
} from "~/components/zerops/SidebarProductionChip.logic";
import type { SitesMate, SitesPanel } from "~/components/zerops/SidebarProjectSites";

import type { EvidenceFixture, FlowEvidence } from "./mount";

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
  word: "Healthy",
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
    answering = false,
  }: Partial<Pick<SitesProps, "production" | "stages" | "mates" | "line" | "answering">>,
  evidence?: Omit<FlowEvidence, "viewer">,
): EvidenceFixture<SitesProps> {
  return {
    kind: "evidence",
    props: {
      answering,
      groupId,
      projectName,
      production,
      stages,
      mates,
      line,
      panelMates: mates,
      query: "",
      focusSection: undefined,
      onAskToFix: ignore,
      onOpenStop: () => ignore,
      onQuery: ignore,
      onClose: ignore,
    },
    evidence: { viewer, ...evidence },
  };
}

const VERSION_MATE = mate("sprig", "Elli", ["olive", "clover"], {
  routes: [route("appstage", "appstage.sprig.example")],
  hostnames: ["apppool", "appstage"],
  pools: ["apppool"],
});
const VERSION_ENVIRONMENT = EnvironmentId.make("env-sprig-elli");
const VERSION_AT = "2026-11-28T08:15:00.000Z";
const SITE_PREVIEW = {
  kind: "version",
  repo: "apppool",
  part: "appstage",
  number: 7,
  version: 3,
} satisfies HqPreview;
const SITE_CHANGE = {
  repo: SITE_PREVIEW.repo,
  number: SITE_PREVIEW.number,
  mateProjectId: VERSION_MATE.candidate.project.id,
  title: "Colours",
  state: "open",
  hasHead: true,
  updatedAt: VERSION_AT,
  standing: { draft: null, change: { kind: "mergeable" } },
  may: ["review"],
  asks: false,
  acceptedVersion: {
    number: SITE_PREVIEW.version,
    head: "a".repeat(40),
    title: "Colours",
    acceptedAt: VERSION_AT,
  },
} satisfies HqNavigationChange;

const SITE_REPO = {
  name: "apppool",
  url: "https://hq.example/git/team/sprig/apppool.git",
  mainHead: null,
  updatedAt: VERSION_AT,
} satisfies RepoListEntry;

const SITE_DRAFT = {
  appId: "sprig",
  mateProjectId: VERSION_MATE.candidate.project.id,
  repo: SITE_REPO.name,
  number: 8,
  branch: "feature/extra-page",
  title: "An extra page",
  body: "",
  state: "open",
  head: null,
  mergedSha: null,
  landedHead: null,
  openedAt: VERSION_AT,
  mergedAt: null,
  closedAt: null,
  updatedAt: VERSION_AT,
  mergeability: "unknown",
  behind: false,
  comments: 0,
  standing: { draft: { kind: "working" }, change: null },
  may: [],
  asks: false,
} satisfies HqChange;

const SITE_DRAFTS = [
  SITE_DRAFT,
  { ...SITE_DRAFT, number: 9, branch: "feature/filter", title: "Filter the results" },
  { ...SITE_DRAFT, number: 10, branch: "feature/quick-add", title: "Add a shortcut" },
];

const draftLeases = SITE_DRAFTS.map((draft, index): ZeropsLease => ({
  alias: `apppool-${index + 1}`,
  pool: SITE_REPO.name,
  branch: draft.branch,
  repo: SITE_REPO.url,
  acquiredAt: VERSION_AT,
  state: "held",
  devServers: [
    {
      name: "web",
      url: `https://draft-${draft.number}.sprig.example`,
      status: "running",
      readAt: VERSION_AT,
    },
  ],
}));

const envelope = {
  phase: "idle",
  environment: "container",
  project: { id: VERSION_MATE.candidate.project.id, name: VERSION_MATE.name },
  generated: VERSION_AT,
  leases: [],
  services: [
    {
      status: "ACTIVE",
      bootstrapped: true,
      hostname: "apppool",
      typeVersion: "swarm@1",
      runtimeClass: "pool",
      stages: [{ hostname: "appstage" }],
    },
    {
      status: "ACTIVE",
      bootstrapped: true,
      hostname: "appstage",
      typeVersion: "bun@1.3",
      runtimeClass: "dynamic",
    },
  ],
} satisfies ZeropsStateEnvelope;

// The copy feed pairs the workspace and stage. HQ reports the version on that stage.
const copyId = encodeURIComponent(JSON.stringify([VERSION_ENVIRONMENT, {}]));
const hqRevision = { kind: "hq", incarnation: "fixture", revision: 1 } as const;
type Baseline = Extract<
  NonNullable<FlowEvidence["account"]>["commits"][number],
  { kind: "baseline-commit" }
>;

const draftDetail = {
  kind: "baseline-commit",
  scope: "hq:sites-fixture:hq-app-detail:sprig",
  generation: 0,
  via: "hq-stream",
  members: ["sprig/repos", "sprig/changes"],
  rows: [
    {
      family: "hqAppDetail",
      id: "sprig/repos",
      value: { kind: "repos", value: [SITE_REPO] },
      revision: hqRevision,
    },
    {
      family: "hqAppDetail",
      id: "sprig/changes",
      value: { kind: "changes", value: SITE_DRAFTS },
      revision: hqRevision,
    },
  ],
} satisfies Baseline;

const stageProjectId = "p-sprig-stage";
const stageServiceId = "stage-app";
const stageRoute = route("app", "stage.sprig.example");

function stageSnapshot(
  listing: "projects" | "services" | "routings",
  row: Baseline["rows"][number],
): Baseline {
  return {
    kind: "baseline-commit",
    scope: `zerops:sites-fixture:${listing}`,
    generation: 0,
    via: "zerops-read",
    members: [row.id],
    rows: [row],
  };
}

const stageRevision = { kind: "zerops", version: 1 } as const;
const stagePublicAccess = [
  stageSnapshot("projects", {
    family: "project",
    id: stageProjectId,
    value: { id: stageProjectId, name: "Sprig stage", clientId: "sites-fixture", status: "ACTIVE" },
    revision: stageRevision,
  }),
  stageSnapshot("services", {
    family: "service",
    id: stageServiceId,
    value: {
      id: stageServiceId,
      projectId: stageProjectId,
      name: stageRoute.service,
      status: "ACTIVE",
      ports: [{ port: stageRoute.port, scheme: "http" }],
    },
    revision: stageRevision,
  }),
  stageSnapshot("routings", {
    family: "publicRouting",
    id: "sprig-stage-route",
    value: {
      projectId: stageProjectId,
      sslEnabled: true,
      domains: [{ domainName: stageRoute.host, sslStatus: "ACTIVE" }],
      locations: [{ serviceStackId: stageServiceId, path: "/", port: stageRoute.port }],
    },
    revision: stageRevision,
  }),
];

const versionFixture = (withDraftsAndStage: boolean) =>
  fixture(
    "sprig",
    "Sprig",
    {
      mates: [VERSION_MATE],
      ...(withDraftsAndStage
        ? {
            answering: true,
            stages: () => ({
              stops: [stop({ name: "stage", projectId: stageProjectId, routes: [stageRoute] })],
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
              projectId: envelope.project.id,
              name: VERSION_MATE.name,
              tint: VERSION_MATE.tint,
              shape: VERSION_MATE.shape,
              project: "Sprig",
              groupId: "sprig",
              projectUrl: "https://app.zerops.io/project/sprig-elli",
              connected: true,
            },
          ],
        ]),
      },
      account: {
        orgId: "sites-fixture",
        commits: [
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
                    services: envelope.services,
                    leases: withDraftsAndStage ? draftLeases : envelope.leases,
                  },
                  observedAtMs: Date.parse(envelope.generated),
                },
                revision: { kind: "mate-link", sequence: 1 },
              },
            ],
          },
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
                  projectIds: [envelope.project.id],
                  changes: [SITE_CHANGE],
                },
                revision: hqRevision,
              },
            ],
          },
          {
            kind: "baseline-commit",
            scope: "hq:sites-fixture:hq-placements",
            generation: 0,
            via: "hq-stream",
            members: [envelope.project.id],
            rows: [
              {
                family: "placement",
                id: envelope.project.id,
                value: {
                  projectId: envelope.project.id,
                  name: VERSION_MATE.name,
                  appId: "sprig",
                  kind: "mate",
                  mate: {
                    madeBy: null,
                    standupRequestedBy: null,
                    bornAt: VERSION_AT,
                    preview: [SITE_PREVIEW],
                  },
                },
                revision: hqRevision,
              },
            ],
          },
          ...(withDraftsAndStage ? [draftDetail, ...stagePublicAccess] : []),
        ],
      },
    },
  );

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
    since: "2026-11-28T08:12:54.000Z",
    version: "v0.1.61",
    kind: "build",
    versionId: undefined,
    rank: 2,
  },
];

export const sitesFixtures = {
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
            word: "Releasing v0.1.61",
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
          version: "a41c09e",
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
          version: "3e9d1aa",
          routes: [route("storefront", "qa.atlas.example.app")],
        }),
        stop({
          name: "beta",
          version: "release/4.13",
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
  version: versionFixture(false),
  "all-sites-with-drafts": versionFixture(true),
};
