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

// Zerops still lists a project while HQ cannot place Mates in the organization.
const platformOnly = [zeropsProject("office", "Office")];

export const overviewFixtures = {
  default: overview(listed),
  "waits-held": { ...wizzardHeldOverview, props: {} },
  "places-with-addresses": {
    ...overview(listed),
    evidence: projectPageFixtures["once-full"].evidence,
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
    commits: [projectDetail(postcards.id, [])],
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
