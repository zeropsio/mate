import { mateLineLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import {
  overviewStandingLiterals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { ComponentProps } from "react";

import type { ZeropsProjectsPage } from "~/components/zerops/ZeropsProjectsPage";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./overview.states";
import { boardStageEvidence, boardTaskReads, boardWorkRead } from "./project-board.fixtures";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  projectPageFixtures,
  withConnectedMates,
  zeropsProject,
} from "./project-page.fixtures";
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
const listed = {
  apps: [tea, postcards],
  placements: [wren, finch],
  projects,
  commits: [projectDetail(tea.id, []), projectDetail(postcards.id, [])],
} as const;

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
    commits: [projectDetail(postcards.id, [])],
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

/** Every standing `mateLineLiterals` holds, one application per case. */
const mateLines = {
  apps: mateLineLiterals.map((item) =>
    projectApp(item.id, item.project, {
      projectIds: item.mates.map((mate) => mate.id),
      changes: item.mates.flatMap((mate) => mate.changes),
    }),
  ),
  placements: mateLineLiterals.flatMap((item) =>
    item.mates.map((mate) => matePlacement(item.id, mate.id, `${item.project} - ${mate.name}`)),
  ),
  projects: mateLineLiterals.flatMap((item) =>
    item.mates.map((mate) => zeropsProject(mate.id, `${item.project} - ${mate.name}`, ["mate"])),
  ),
  commits: mateLineLiterals.map((item) => projectDetail(item.id, [])),
};

// Zerops still lists a project while HQ cannot place Mates in the organization.
const platformOnly = [zeropsProject("office", "Office")];

const paperTask = {
  ...boardStageEvidence.stageTask,
  id: "choose-paper",
  title: "Choose paper stock",
  state: "waiting",
  detail: "Can we use recycled stock?",
  mate: { projectId: "finch", name: "Finch" },
  taker: { kind: "pool", mateProjectId: "finch" },
  change: null,
  endedAt: null,
  work: { key: "t:choose-paper", state: "making", stands: null },
} as const satisfies HqAppTask;
const galleryTask = {
  ...boardStageEvidence.stageTask,
  id: "filter-gallery",
  title: "Filter postcards by city",
  state: "review",
  change: { repo: "web", number: 7 },
  work: { key: "c:web:7", state: "checked", stands: null },
} as const satisfies HqAppTask;
const askedAt = minutesAgo(5);
const teaDraft = {
  ...overviewStandingLiterals.author[0]!,
  ...standingLiterals.ready,
  number: 3,
  title: "Add an iced tea option",
  mateProjectId: "wren",
};
const galleryChange = {
  ...overviewStandingLiterals.merger[0]!,
  ...standingLiterals.mergeableSoleMerger,
  ...galleryTask.change,
  mateProjectId: "finch",
  work: galleryTask.work,
  task: {
    id: galleryTask.id,
    title: galleryTask.title,
    source: { kind: "board", title: galleryTask.title, putBy: "studio-viewer" },
  },
} as const;
const postcardProduction = boardStageEvidence.environments.find(
  ({ tier }) => tier === "production",
)!;
const waiting = {
  ...listed,
  apps: [
    { ...tea, asks: { "c:web:3": { kind: "accept", since: askedAt } } },
    {
      ...postcards,
      asks: {
        [paperTask.work.key]: { kind: "answer", since: askedAt },
        [galleryTask.work.key]: { kind: "merge", since: askedAt },
      },
      asksYou: [{ appId: postcards.id, taskId: paperTask.id, title: paperTask.title, askedAt }],
      environments: [
        {
          ...postcardProduction,
          release: {
            id: "postcards-rollout",
            tag: "v1.2.0",
            requestedBy: "studio-viewer",
            planned: true,
            ended: true,
            landed: false,
            endedAt: askedAt,
            leftOut: [],
          },
        },
      ],
    },
  ],
  commits: [
    projectDetail(tea.id, [{ kind: "changes", value: [teaDraft] }]),
    boardWorkRead(tea.id, [teaDraft], "studio-viewer"),
    projectDetail(postcards.id, [{ kind: "changes", value: [galleryChange] }]),
    boardWorkRead(postcards.id, [galleryChange], "studio-viewer"),
    ...boardTaskReads(postcards.id, [paperTask, galleryTask]),
  ],
} as const satisfies ProjectFacts;

export const overviewFixtures = {
  default: overview(listed),
  "places-with-addresses": {
    ...overview(listed),
    evidence: projectPageFixtures["once-full"].evidence,
  },
  "mate-lines": withConnectedMates(
    overview(mateLines),
    mateLineLiterals.flatMap((item) =>
      item.mates.map((mate) => ({ ...mate, appId: item.id, appName: item.project })),
    ),
  ),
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
    commits: [projectDetail(postcards.id, [])],
  }),
  mine: overview(listed, "?show=mine"),
  waiting: overview(waiting, "?show=waiting"),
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
