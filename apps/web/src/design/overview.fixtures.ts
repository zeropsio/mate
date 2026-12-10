import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { ComponentProps } from "react";

import type { ZeropsProjectsPage } from "~/components/zerops/ZeropsProjectsPage";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./overview.states";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  projectPageFixtures,
  zeropsProject,
} from "./project-page.fixtures";
import { wizzardHeldOverview } from "./project-home.fixtures";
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
function boardTasks(appId: string, tasks: ReadonlyArray<HqAppTask>): Commit {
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

function overview(
  facts: ProjectFacts,
  search: "" | "?show=mine" | "?show=waiting" = "",
): EvidenceFixture<OverviewProps> {
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: `/zerops${search}` },
    evidence: projectEvidence(facts),
  };
}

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
    ...wizzardHeldOverview,
    evidence: withEmptyBoards(wizzardHeldOverview.evidence, ["wizzard"]),
    props: {},
  },
  "places-with-addresses": {
    ...overview(listed),
    evidence: withEmptyBoards(projectPageFixtures["once-full"].evidence, [tea.id]),
  },
  "works-cannot-create": overview({ ...listed, roleCode: "BASIC_USER" }),
  "O-kept": overview({
    ...listed,
    apps: [...listed.apps, projectApp("archive", "Archive")],
  }),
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
