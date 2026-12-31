import type { HqMateServiceAsk } from "@t3tools/shared/hqStream";
import { cacheAsk, databaseAsk } from "./service-asks.fixtures";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import { EnvironmentId, ThreadId, TurnId, type MateAttention } from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import type { ComponentProps } from "react";

import type { ZeropsProjectsPage } from "~/components/zerops/ZeropsProjectsPage";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./overview.states";
import {
  failedMateListing,
  failedMateServices,
  failedWorker,
  matePlacement,
  projectApp,
  projectDetail,
  knownProjectFixture,
  projectEvidence,
  projectFixtureEnvironment,
  projectFixtureWeb,
  stopServices,
  projectFixtureBaseline,
  projectFixtureOrg,
  projectPageFixtures,
  zeropsProject,
} from "./project-page.fixtures";
import {
  kettleHeldOverview,
  overviewAddress,
  overviewCandidate,
  overviewMateActivity,
  overviewStop,
} from "./project-home.fixtures";
import { appWaits } from "./navigation-apps.fixtures";
import { minutesAgo } from "./time.fixtures";
import {
  answeredLater,
  BUSY_MERGED,
  boardTasks,
  crewDigest,
  crewmate,
  pulse,
  asksDay,
  ASKED_DAY,
  BUSY_DAY,
  CALM_DAY,
  COLLEAGUES_ONLY,
  GITHUB_OFF,
  LEFT_BEHIND,
  OLD_KEY,
  ONE_PROJECT,
  OPERATION_WAITS,
  mediaWaits,
  ORGANIZATION_WAITS,
  READ_ASK,
  replyDay,
  REPO_ASK_STOPPED,
  RELEASE_OF_COMMITS,
  overviewDay,
  askOfOwner,
  wantedLive,
} from "./overview-day.fixtures";

export type OverviewProps = ComponentProps<typeof ZeropsProjectsPage>;
export { boardTasks };
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type ProjectFacts = Parameters<typeof projectEvidence>[0];

const tea = projectApp("tea", "Tea", { projectIds: ["wren"] });
const postcards = projectApp("postcards", "Postcards", { projectIds: ["finch"] });
const wren = matePlacement(tea.id, "wren", "Tea - Wren");
const finch = matePlacement(postcards.id, "finch", "Postcards - Finch", {
  mine: false,
  entry: "read_only",
});
const projects = [
  zeropsProject("wren", "Tea - Wren", ["mate"]),
  zeropsProject("finch", "Postcards - Finch", ["mate"]),
];

/** Evidence that also holds each project's Board as empty: its card paints with what it reads. */
function withEmptyBoards(evidence: FlowEvidence, appIds: ReadonlyArray<string>): FlowEvidence {
  const { account } = evidence;
  if (account === undefined) return evidence;
  const boards = appIds.map((appId) => boardTasks(appId, []));
  return { ...evidence, account: { ...account, commits: [...account.commits, ...boards] } };
}

const listed = {
  apps: [tea, postcards],
  placements: [wren, finch],
  projects,
  commits: [
    projectDetail(tea.id, []),
    projectDetail(postcards.id, []),
    boardTasks(tea.id, []),
    boardTasks(postcards.id, []),
  ],
} as const;

/** A task of a project's Board, put on it `minutes` ago, nobody's yet. */
function task(
  id: string,
  title: string,
  minutes: number,
  facts: Partial<HqAppTask> = {},
): HqAppTask {
  return {
    id,
    title,
    label: "Board",
    url: null,
    state: "queued",
    mate: null,
    requestedBy: null,
    createdAt: minutesAgo(minutes),
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
    ...hqFiled(id, title, facts.state ?? "queued", facts.change ?? null, facts.work),
    ...facts,
  };
}

/** A task a person took into their Mate `minutes` ago. */
function taken(userId: string, mateProjectId: string, minutes: number): Partial<HqAppTask> {
  return {
    state: "taken",
    taker: { kind: "person", userId, mateProjectId },
    takenAt: minutesAgo(minutes),
    startedAt: minutesAgo(minutes),
  };
}

// Tea: the viewer's Wren on one task, three waiting; Postcards: a colleague's Finch on one.
const boards = {
  ...listed,
  commits: [
    projectDetail(tea.id, []),
    projectDetail(postcards.id, []),
    boardTasks(tea.id, [
      task("seasonal", "Add a seasonal tea list", 600, taken("studio-viewer", "wren", 40)),
      task("brewing", "Show brewing times in °C and °F", 2_880, { position: 1 }),
      task("newsletter", "Send a monthly newsletter", 1_440, { position: 2 }),
      task("gift-cards", "Offer gift cards at checkout", 180, { position: 3 }),
    ]),
    boardTasks(postcards.id, [
      task("by-city", "Group postcards by city", 900, taken("studio-colleague", "finch", 190)),
    ]),
  ],
};

/** A Mate HQ holds live: its own conversation, and its crews as HQ's digest of it says them. */
interface LiveMate {
  readonly projectId: string;
  /** What its person last asked it, and its last words. */
  readonly asked: string;
  readonly said: string;
  /** Its own conversation's turn runs, begun `minutes` ago; else it ended then. */
  readonly working: boolean;
  readonly minutes: number;
  readonly crew?: CrewDigest;
}

/**
 * HQ's Mates as one answer, as HQ sends them: each live, its attention and its overview with its
 * crews. Every overview below has it, as HQ answers it before the cards fill; none live by default.
 */
function liveMates(mates: ReadonlyArray<LiveMate>): ReadonlyArray<Commit> {
  const revision = { kind: "hq", incarnation: "fixture", revision: 1 } as const;
  const rows = mates.map((mate) => {
    const at = minutesAgo(mate.minutes);
    const environmentId = EnvironmentId.make(mate.projectId);
    const threadId = ThreadId.make(`${mate.projectId}-main`);
    const turnId = TurnId.make(`${mate.projectId}-turn`);
    const attention: MateAttention = {
      source: { environmentId, epoch: 1, incarnation: "fixture", revision: 1 },
      mainThreadId: threadId,
      lastThreadId: threadId,
      working: mate.working ? 1 : 0,
      waiting: 0,
      results: mate.working ? [] : [{ threadId, turnId, completedAt: at }],
      questions: [],
      truncated: false,
    };
    return { mate, at, environmentId, threadId, turnId, attention };
  });
  return [
    projectFixtureBaseline(
      `hq:${projectFixtureOrg}:hq-mates`,
      rows.map(({ mate, at, environmentId, threadId, turnId, attention }) => ({
        family: "hqMate",
        id: mate.projectId,
        revision,
        value: {
          presence: { online: true, since: minutesAgo(600), overview: "live" },
          overview: {
            identity: { environmentId, serverVersion: "0.16.800" },
            threads: { list: [], omitted: 0 },
            crew: mate.crew === undefined ? { status: "off" } : { status: "applied", ...mate.crew },
            logins: {},
            main: {
              id: threadId,
              title: mate.asked,
              hasPendingApprovals: false,
              hasPendingUserInput: false,
              hasActionableProposedPlan: false,
              interactionMode: "default",
              backgroundLiveness: null,
              session: null,
              latestTurn: {
                turnId,
                state: mate.working ? "running" : "completed",
                requestedAt: at,
                startedAt: at,
                completedAt: mate.working ? null : at,
              },
              latestUserMessageAt: at,
              updatedAt: at,
              latestUserMessagePreview: { text: mate.asked },
              latestMessagePreview: { role: "assistant", text: mate.said },
              planProgress: null,
              pendingQuestion: null,
              usagePause: null,
              liveStep: null,
            },
          },
          attention,
          attentionState: "live",
          unread: [],
        },
      })),
    ),
    projectFixtureBaseline(
      `hq:${projectFixtureOrg}:mate-attention`,
      rows.map(({ mate, attention }) => ({
        family: "mateAttention",
        id: mate.projectId,
        revision,
        value: attention,
      })),
    ),
  ];
}

// What people and Mates want of Tea's owner: what Needs you says of it on Tea's card, by case.
const roster = projectFixtureBaseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
  {
    family: "organizationMembers",
    id: projectFixtureOrg,
    revision: { kind: "zerops", version: 1 },
    value: (
      [
        ["studio-viewer", "Petra Malá"],
        ["studio-kim", "Kim Lane"],
        ["studio-ada", "Ada Park"],
      ] as const
    ).map(([userId, fullName]) => ({
      id: userId === "studio-viewer" ? "studio-membership" : `cu-${userId}`,
      userId,
      status: "ACTIVE",
      roleCode: userId === "studio-viewer" ? "OWNER" : "ADMIN",
      user: { id: userId, fullName },
    })),
  },
]);
type Asks = NonNullable<Parameters<typeof projectApp>[2]>["asks"];

/** A task Kim put for the owner's Wren on Tea's Board. */
const docsHeader = {
  "t:docs-header": {
    kind: "take",
    since: minutesAgo(12),
    title: "Fix the docs header",
    mate: "wren",
    by: "studio-kim",
  },
} as const satisfies Asks;
/** Kim asked for one change's release. */
const giftCards = wantedLive([askOfOwner("studio-kim", 25, [12])], "Gift cards at checkout");
/** Kim, then Ada, asked for three changes' release. */
const threeWanted = wantedLive([
  askOfOwner("studio-kim", 25, [12]),
  askOfOwner("studio-ada", 18, [14, 15]),
]);
/** Ada's own change, which she asked the owner by name to merge. */
const search18 = {
  "c:18": {
    kind: "merge",
    since: minutesAgo(50),
    title: "Faster search in the tea list",
    by: "studio-ada",
  },
} as const satisfies Asks;
/** Tasks of the owner's that wait on them with no Mate of theirs, and one from outside the team. */
const boardAsks = {
  "t:newsletter": { kind: "answer", since: minutesAgo(9), title: "Send a monthly newsletter" },
  "t:sizes": { kind: "retry", since: minutesAgo(70), title: "Show parcel sizes" },
  "t:outside": { kind: "approve", since: minutesAgo(120), title: "Wrong price of Sencha" },
} as const satisfies Asks;

const teaProduction = "tea-production";
/** Tea with its Production and the owner's Wren, whose card asks for what `asks` says. */
function askingOverview(
  asks: Asks,
  wrenIs: {
    /** Its computer is stopped. */
    readonly stopped?: true;
    /** Its agent waits for the owner's sign-in. */
    readonly signIn?: true;
    readonly question?: string;
    /** A service its project came with never built. */
    readonly notBuilt?: true;
    /** Its Draft is ready to accept. */
    readonly draft?: true;
    /** The next release, and who asks the owner for it. */
    readonly releases?: ReturnType<typeof wantedLive>;
  } = {},
): EvidenceFixture<OverviewProps> {
  const draft = {
    key: "c:21",
    number: 21,
    title: "Seasonal tea list",
    standing: { draft: { kind: "ready" }, change: null },
  } as const;
  const base = matePlacement(tea.id, "wren", "Tea - Wren", {
    mine: true,
    entry: "operates",
    ownerUserId: "studio-viewer",
  });
  const placement =
    wrenIs.draft === true
      ? {
          ...base,
          mate: {
            ...base.mate,
            work: {
              key: draft.key,
              state: "making",
              title: draft.title,
              standing: draft.standing,
              liveTag: null,
              busy: [],
              failed: [],
            },
          },
        }
      : base;
  const app = projectApp("tea", "Tea", {
    projectIds: ["wren", teaProduction],
    environments: [projectFixtureEnvironment(teaProduction, "production", "Production")],
    ...wrenIs.releases,
    asks: {
      ...asks,
      ...(wrenIs.draft === true
        ? { [draft.key]: { kind: "accept", since: minutesAgo(40), title: draft.title } }
        : {}),
    },
    changes:
      wrenIs.draft === true
        ? [
            {
              number: draft.number,
              repos: [{ repo: "tea", hasHead: true }],
              mateProjectId: "wren",
              title: draft.title,
              state: "open",
              updatedAt: minutesAgo(40),
              standing: draft.standing,
              may: ["review"],
              asks: true,
              open: null,
            },
          ]
        : [],
  });
  // HQ's word on what waits: a Take whose Mate is stopped or signed out says so.
  const waits = appWaits(app).map((row) =>
    row.need === "take"
      ? {
          ...row,
          ...(wrenIs.stopped === true ? { stopped: true } : {}),
          ...(wrenIs.signIn === true ? { signIn: true } : {}),
        }
      : row,
  );
  const web = {
    ...projectFixtureWeb(teaProduction),
    activeAppVersion: { id: "tea-7", name: "v7 7c1f0aa", source: "GIT" },
  };
  const fixture = overview(
    {
      ...listed,
      apps: [{ ...app, waits }, postcards],
      placements: [
        wrenIs.notBuilt === true
          ? failedWorker(placement as typeof base)
          : (placement as typeof base),
        finch,
      ],
      projects: [...projects, zeropsProject(teaProduction, "Tea Production")],
      services: [
        ...(wrenIs.notBuilt === true
          ? failedMateServices("wren")
          : [
              {
                id: "wren-zcp",
                projectId: "wren",
                name: "zcp",
                base: "zcp@1",
                status: wrenIs.stopped === true ? ("STOPPED" as const) : ("ACTIVE" as const),
              },
            ]),
        web,
      ],
      routings: [overviewAddress(teaProduction, ["tea.example.com"])],
      stopServices: {
        [teaProduction]: stopServices(teaProduction, {
          state: "known",
          asOf: { ordinal: 1, atMs: Date.parse(minutesAgo(300)) },
          coverage: "complete",
          freshness: { kind: "live" },
          value: {
            kind: "running",
            activatedAt: minutesAgo(300),
            version: {
              name: "v7",
              label: "v7",
              sha: "7c1f0aa".padEnd(40, "0"),
              commit: "7c1f0aa",
              taggedBy: undefined,
            },
          },
        }),
      },
      commits: [
        roster,
        ...(wrenIs.notBuilt === true ? [failedMateListing("wren")] : []),
        projectDetail(tea.id, []),
        projectDetail(postcards.id, []),
        projectFixtureBaseline(`zerops:${projectFixtureOrg}:project-services:${teaProduction}`, [
          {
            family: "service",
            id: web.id,
            value: web,
            revision: { kind: "zerops", version: 1 },
          },
        ]),
        boardTasks(tea.id, [
          task("brewing", "Show brewing times in °C and °F", 2_880, { position: 3 }),
        ]),
        boardTasks(postcards.id, [
          task("by-city", "Group postcards by city", 900, taken("studio-colleague", "finch", 190)),
        ]),
        projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-mate-parts`, [
          {
            family: "mateParts",
            id: "wren",
            revision: { kind: "hq", incarnation: "fixture", revision: 1 },
            value: {
              everSignedIn: {},
              waitsOnViewer: true,
              waits:
                wrenIs.question === undefined
                  ? []
                  : [{ kind: "mate", key: "wren-main", need: "input", mate: "wren" }],
            },
          },
        ]),
        ...overviewMateActivity(
          "wren",
          "Add a seasonal tea list",
          wrenIs.question ??
            (wrenIs.draft === true
              ? "The Draft is ready."
              : "Seasonal teas now have their own page."),
          3,
          wrenIs.signIn === true ? "needed" : undefined,
          wrenIs.question,
        ),
      ],
    },
    "",
    null,
  );
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      atomSeeds: {
        ...fixture.evidence.atomSeeds,
        candidates: knownProjectFixture([
          overviewCandidate("wren", "Wren", tea.id, "Tea"),
          overviewCandidate("finch", "Finch", postcards.id, "Postcards"),
          overviewStop(
            teaProduction,
            "Production",
            "production",
            ["tea.example.com"],
            "ACTIVE",
            tea.id,
            "Tea",
          ),
        ]),
      },
    },
  };
}

function overview(
  facts: ProjectFacts,
  search: "" | "?show=mine" | "?show=waiting" | "?show=working" = "",
  /** Its live Mates; `null` where `facts` commit HQ's Mates themselves. */
  mates: ReadonlyArray<LiveMate> | null = [],
): EvidenceFixture<OverviewProps> {
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: `/zerops${search}` },
    evidence: projectEvidence(
      facts.apps === undefined || mates === null
        ? facts
        : { ...facts, commits: [...(facts.commits ?? []), ...liveMates(mates)] },
    ),
  };
}

// Ledger: a colleague's Rook, whose crew stands waiting on its owner by name.
const ledger = projectApp("ledger", "Ledger", { projectIds: ["rook"] });
const colleague = { mine: false, entry: "read_only", ownerUserId: "studio-colleague" } as const;
const working = {
  apps: [tea, postcards, ledger],
  placements: [
    wren,
    { ...finch, person: colleague },
    matePlacement(ledger.id, "rook", "Ledger - Rook", colleague),
  ],
  projects: [...projects, zeropsProject("rook", "Ledger - Rook", ["mate"])],
  commits: [
    ...listed.commits,
    projectDetail(ledger.id, []),
    boardTasks(ledger.id, []),
    // Who the colleague is, as the organization's members name them.
    projectFixtureBaseline(`zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`, [
      {
        family: "organizationMembers",
        id: projectFixtureOrg,
        revision: { kind: "zerops", version: 1 },
        value: [
          {
            id: "studio-membership",
            userId: "studio-viewer",
            status: "ACTIVE",
            roleCode: "OWNER",
            user: { id: "studio-viewer", fullName: "Ada Viewer" },
          },
          {
            id: "colleague-membership",
            userId: "studio-colleague",
            status: "ACTIVE",
            roleCode: "ADMIN",
            user: { id: "studio-colleague", fullName: "Dana Kerr" },
          },
        ],
      },
    ]),
  ],
};

// Wren works in its own conversation, and has two crews: one at work, one up next behind it. Finch,
// a colleague's, rests while its crew works. Rook's crew stands on its owner.
const workingMates: ReadonlyArray<LiveMate> = [
  {
    projectId: "wren",
    asked: "Add a seasonal tea list",
    said: "Reading the menu's data model.",
    working: true,
    minutes: 6,
    crew: crewDigest({
      crewmates: [
        crewmate("ines", "violet", "idle", true),
        crewmate("theo", "sky", "working"),
        crewmate("juno", "coral", "working"),
      ],
      others: [{ handle: "pax", displayName: "Pax", tint: "olive", lead: true }],
      crews: [
        {
          crew: "main",
          name: "Harvest crew",
          pulse: pulse("works", 42, { who: ["theo", "juno"] }),
          progress: { done: 11, total: 20 },
        },
        {
          crew: "pack",
          name: "Packaging crew",
          pulse: pulse("waits", 60, { on: "crew", behind: "Harvest crew" }),
        },
      ],
    }),
  },
  {
    projectId: "finch",
    asked: "Group postcards by city",
    said: "The crew is on it.",
    working: false,
    minutes: 25,
    crew: crewDigest({
      crewmates: [crewmate("lena", "rose", "idle", true), crewmate("milo", "sky", "working")],
      crews: [
        {
          crew: "main",
          name: "Print crew",
          pulse: pulse("works", 9, { who: ["milo"] }),
          progress: { done: 3, total: 8 },
        },
      ],
    }),
  },
  {
    projectId: "rook",
    asked: "Reconcile the March invoices",
    said: "Two invoices need a decision.",
    working: false,
    minutes: 14,
    crew: crewDigest({
      crewmates: [crewmate("vera", "teal", "idle", true), crewmate("odin", "amber")],
      crews: [
        {
          crew: "main",
          name: "Audit crew",
          pulse: pulse("waits", 14, { on: "you" }),
          progress: { done: 5, total: 7 },
        },
      ],
    }),
  },
];

function newTeammate(canCreateProjects: boolean): EvidenceFixture<OverviewProps> {
  const grant = canCreateProjects ? "ADMIN" : "READ_ONLY";
  return overview({
    apps: [postcards],
    placements: [
      { ...finch, person: { mine: false, entry: canCreateProjects ? "watches" : "read_only" } },
    ],
    projects: [{ ...projects[1]!, viewerRoleCode: grant }],
    roleCode: "NO_ACCESS",
    canCreateProjects,
    organization: { build: "fixture", viewer: { firstSignedInAt: minutesAgo(15), founder: false } },
    commits: [projectDetail(postcards.id, []), boardTasks(postcards.id, [])],
  });
}

function outsideContainers(names: ReadonlyArray<string>) {
  const containers = names.map((name, i) => zeropsProject(`outside-${i}`, name));
  return overview({
    ...listed,
    projects: [...projects, ...containers],
    services: containers.map(({ id }) => ({
      id: `${id}-zcp`,
      projectId: id,
      name: "zcp",
      base: "zcp@1",
      status: "ACTIVE",
    })),
  });
}

const scope = `hq:${projectFixtureOrg}`;
const atMs = Date.parse(minutesAgo(5));
const hqDemand: Commit = {
  kind: "stream",
  key: scope,
  now: atMs,
  event: { kind: "demand", demanded: true },
};
const readRefused: Commit = {
  kind: "stream",
  key: scope,
  now: atMs,
  event: {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "authoritative-denial", message: "HQ refused the applications read." },
  },
};
function connectionLost(now: number): Commit {
  return {
    kind: "stream",
    key: scope,
    now,
    event: {
      kind: "fault",
      jitter: 0,
      fault: { outcome: "transient", message: "No answer." },
    },
  };
}

// Zerops still lists a project while HQ cannot place Mates in the organization.
const platformOnly = [zeropsProject("office", "Office")];

/** A day where HQ refuses a Continue pressed here. */
const continueRefused = (
  fixture: EvidenceFixture<OverviewProps>,
): EvidenceFixture<OverviewProps> => ({
  ...fixture,
  evidence: {
    ...fixture.evidence,
    refusals: {
      "continue-operation": { code: "unauthenticated", reason: "zerops_person_required" },
    },
  },
});

/** A day's evidence while HQ's stream is lost past its grace: what it last said stands. */
function hqSilent(fixture: EvidenceFixture<OverviewProps>): EvidenceFixture<OverviewProps> {
  const { account } = fixture.evidence;
  if (account === undefined) return fixture;
  return {
    ...fixture,
    evidence: {
      ...fixture.evidence,
      account: {
        ...account,
        commits: [
          ...account.commits,
          hqDemand,
          { kind: "stream", key: scope, now: atMs, event: { kind: "handshake" } },
          { kind: "stream", key: scope, now: atMs, event: { kind: "baseline-committed" } },
          connectionLost(atMs),
          {
            kind: "stream",
            key: scope,
            now: atMs + 30_000,
            event: { kind: "grace-over", since: atMs },
          },
        ],
      },
    },
  };
}

const serviceDay = (serviceAsks: ReadonlyArray<HqMateServiceAsk>) =>
  overviewDay([
    {
      id: "shop",
      name: "Plant shop",
      mates: [{ id: "p-lark", name: "Lark", face: "violet", serviceAsks }],
    },
  ]);

export const overviewFixtures = {
  "asks-service": serviceDay([cacheAsk]),
  "asks-services": serviceDay([cacheAsk, databaseAsk]),
  "asks-service-failed": serviceDay([
    { ...cacheAsk, failed: "The project has reached its service limit." },
  ]),
  "day-busy": overviewDay(BUSY_DAY),
  "day-calm": overviewDay(CALM_DAY),
  "day-one": overviewDay(ONE_PROJECT),
  "release-commits": overviewDay(RELEASE_OF_COMMITS),
  "day-new": overview({ apps: [], placements: [], projects: [] }),
  "day-colleagues": overviewDay(COLLEAGUES_ONLY),
  "day-github": overviewDay(GITHUB_OFF),
  "day-read-ask": overviewDay(ONE_PROJECT, "", [READ_ASK]),
  "day-read-ask-no-mate": overviewDay(
    ONE_PROJECT.map((project) => ({ ...project, mates: [], changes: [] })),
    "?show=waiting",
    [READ_ASK],
  ),
  "day-asked": overviewDay(ASKED_DAY),
  "day-hq-silent": hqSilent(overviewDay(BUSY_DAY)),
  "day-answered": answeredLater(BUSY_DAY, BUSY_MERGED, 4_000),
  "asks-3": overviewDay(asksDay(3)),
  "asks-15": overviewDay(asksDay(15)),
  "asks-30": overviewDay(asksDay(30)),
  default: overview(listed),
  "service-failed": overview(
    {
      apps: [tea],
      placements: [failedWorker(wren)],
      projects: [
        { ...projects[0]!, publicZone: "tea.prg1-zerops.zone", zeropsSubdomainHost: "tea" },
      ],
      services: failedMateServices("wren"),
      commits: [projectDetail(tea.id, []), boardTasks(tea.id, []), failedMateListing("wren")],
    },
    "",
    [
      {
        projectId: "wren",
        asked: "Set up the shop",
        said: "The shop runs. I start on the product page next.",
        working: false,
        minutes: 12,
      },
    ],
  ),
  board: overview(boards),
  "asks-several": askingOverview(
    { ...docsHeader, ...search18 },
    { question: "Should sold-out teas stay in the list?", draft: true, releases: threeWanted },
  ),
  "service-failed-asks": askingOverview(docsHeader, {
    question: "Should sold-out teas stay in the list?",
    notBuilt: true,
  }),
  "asks-release": askingOverview({}, { releases: giftCards }),
  "asks-old-key": overviewDay(OLD_KEY),
  "reply-refused": replyDay("Nobody has this task taken now."),
  "reply-unanswered": replyDay(null),
  "asks-keys": overviewDay(LEFT_BEHIND, "", ORGANIZATION_WAITS),
  "asks-media": overviewDay(ONE_PROJECT, "", mediaWaits("raise-limit")),
  "asks-media-refused": overviewDay(ONE_PROJECT, "", mediaWaits("replace")),
  "asks-operation": continueRefused(overviewDay(BUSY_DAY, "", OPERATION_WAITS)),
  "asks-board": askingOverview(boardAsks),
  "asks-repo-stopped": overviewDay(REPO_ASK_STOPPED),
  "asks-stopped": askingOverview(docsHeader, { stopped: true }),
  "asks-sign-in": askingOverview(docsHeader, { signIn: true }),
  "waits-held": {
    ...kettleHeldOverview,
    evidence: withEmptyBoards(kettleHeldOverview.evidence, ["kettle"]),
    props: {},
  },
  "places-with-addresses": {
    ...overview(listed),
    evidence: withEmptyBoards(projectPageFixtures["once-full"].evidence, [tea.id]),
  },
  "works-cannot-create": overview({ ...listed, roleCode: "BASIC_USER" }),
  "O-outside": outsideContainers(["Field Notes"]),
  "arrival-developer": newTeammate(true),
  "arrival-guest": newTeammate(false),
  "outside-cards": outsideContainers(["Field Notes", "Archive", "Workshop"]),
  "viewer-owner": overview({
    apps: [postcards],
    placements: [finch],
    projects: [projects[1]!],
    commits: [projectDetail(postcards.id, []), boardTasks(postcards.id, [])],
  }),
  mine: overview(listed, "?show=mine"),
  waiting: overview(listed, "?show=waiting"),
  working: overview(working, "?show=working", workingMates),
  "working-all": overview(working, "", workingMates),
  "working-empty": overview(listed, "?show=working"),
  unread: overview({}),
  partial: overview({ apps: listed.apps, placements: listed.placements }),
  "detail-unread": overview({ ...listed, commits: [] }),
  held: overview({
    ...listed,
    commits: [
      ...listed.commits,
      hqDemand,
      { kind: "stream", key: scope, now: atMs, event: { kind: "handshake" } },
      { kind: "stream", key: scope, now: atMs, event: { kind: "baseline-committed" } },
      connectionLost(atMs),
    ],
  }),
  refused: overview({ projects: platformOnly, commits: [readRefused] }),
  unreachable: overview({
    projects: platformOnly,
    commits: [
      hqDemand,
      connectionLost(atMs),
      {
        kind: "stream",
        key: scope,
        now: atMs + 30_000,
        event: { kind: "grace-over", since: atMs },
      },
    ],
  }),
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<OverviewProps>>;
