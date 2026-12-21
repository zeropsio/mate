import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import {
  EnvironmentId,
  ThreadId,
  TurnId,
  type CrewPulse,
  type MateAttention,
} from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { CrewDigest, MateThreadKind } from "@t3tools/shared/mateLink";
import type { ComponentProps } from "react";

import type { ZeropsProjectsPage } from "~/components/zerops/ZeropsProjectsPage";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./overview.states";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureOrg,
  projectPageFixtures,
  zeropsProject,
} from "./project-page.fixtures";
import { kettleHeldOverview } from "./project-home.fixtures";
import { minutesAgo } from "./time.fixtures";

export type OverviewProps = ComponentProps<typeof ZeropsProjectsPage>;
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

/** A project's Board as HQ answered its tasks: what its card's In progress and Backlog draw. */
export function boardTasks(appId: string, tasks: ReadonlyArray<HqAppTask>): Commit {
  const id = JSON.stringify([projectFixtureOrg, appId]);
  return {
    kind: "rows",
    scope: `hq:${projectFixtureOrg}:app-tasks:${id}`,
    generation: 0,
    via: "hq-stream",
    method: "read",
    rows: [
      { family: "hqAppTasks", id, revision: { kind: "mate-link", sequence: 1 }, value: tasks },
    ],
  };
}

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

function overview(
  facts: ProjectFacts,
  search: "" | "?show=mine" | "?show=waiting" | "?show=working" = "",
  mates: ReadonlyArray<LiveMate> = [],
): EvidenceFixture<OverviewProps> {
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: `/zerops${search}` },
    evidence: projectEvidence(
      facts.apps === undefined
        ? facts
        : { ...facts, commits: [...(facts.commits ?? []), ...liveMates(mates)] },
    ),
  };
}

/** A crewmate as HQ's digest names it, at work or at rest. */
function crewmate(handle: string, tint: string, kind: MateThreadKind = "idle", lead = false) {
  return {
    handle,
    displayName: handle[0]!.toUpperCase() + handle.slice(1),
    tint,
    lead,
    threadId: ThreadId.make(`${handle}-crew`),
    threadKind: kind,
    loginKey: null,
  };
}

const pulse = (kind: CrewPulse["kind"], minutes: number, fields: Partial<CrewPulse> = {}) => ({
  kind,
  since: minutesAgo(minutes),
  who: [],
  ...fields,
});

/** A digest with nothing waiting on its person. */
function crewDigest(fields: Pick<CrewDigest, "crewmates" | "crews" | "others">): CrewDigest {
  return { attention: [], readyTasks: [], personLands: true, ...fields };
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
      fault: { outcome: "transient", message: "HQ isn't answering." },
    },
  };
}

// Zerops still lists a project while HQ cannot place Mates in the organization.
const platformOnly = [zeropsProject("office", "Office")];

export const overviewFixtures = {
  default: overview(listed),
  board: overview(boards),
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
