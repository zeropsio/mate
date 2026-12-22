import { ZeropsUserId } from "@t3tools/contracts";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import { navigationApps, type NavigationApp } from "./navigation-apps.fixtures";
import { projectFixtureEnvironment } from "./project-page.fixtures";

export type SidebarCreateProps = Record<string, never>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Seeds = NonNullable<FlowEvidence["atomSeeds"]>;
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = NonNullable<Baseline["rows"]>[number];

const orgId = "sidebar-fixture";
const user = { id: ZeropsUserId.make("sidebar-viewer"), email: "viewer@example.test" };
const hqRevision = { kind: "hq", incarnation: "sidebar-fixture", revision: 1 } as const;
const zeropsRevision = { kind: "zerops", version: 1 } as const;

const baseline = (scope: Baseline["scope"], rows: ReadonlyArray<Row>): Baseline => ({
  kind: "baseline-commit",
  scope,
  generation: 0,
  via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
  members: rows.map(({ id }) => id),
  rows,
});

const project = (id: string, name: string) =>
  ({ id, name, clientId: orgId, status: "ACTIVE", tagList: [] }) as const;
const platform = project("platform", "Billing");
const chief = project("chief", "Viewer's Chief");
const listed = (value: typeof platform): Row => ({
  family: "project",
  id: value.id,
  value,
  revision: zeropsRevision,
});

/** An organization with nothing in it. */
const nothing: ReadonlyArray<Commit> = [
  baseline(`zerops:${orgId}:projects`, []),
  ...[
    "hq-apps",
    "hq-structures",
    "hq-app-changes",
    "hq-app-releases",
    "hq-app-deploys",
    "hq-app-board",
    "hq-placements",
    "hq-births",
  ].map((scope) => baseline(`hq:${orgId}:${scope}`, [])),
];

/** HQ's own value of a Mate that asks nothing of the reader. */
const quietMate = (projectId: string): Commit =>
  baseline(`hq:${orgId}:hq-mate-parts`, [
    {
      family: "mateParts",
      id: projectId,
      revision: hqRevision,
      value: { waitsOnViewer: false, unseen: null },
    },
  ]);

/**
 * A Platform project and no Mate in any project: the person's own Chief is the one placement HQ
 * lists, so it is no first run.
 */
const noMate: ReadonlyArray<Commit> = [
  baseline(`zerops:${orgId}:projects`, [listed(platform), listed(chief)]),
  baseline(`hq:${orgId}:hq-apps`, []),
  baseline(`hq:${orgId}:hq-structures`, []),
  baseline(`hq:${orgId}:hq-app-changes`, []),
  baseline(`hq:${orgId}:hq-app-releases`, []),
  baseline(`hq:${orgId}:hq-app-deploys`, []),
  baseline(`hq:${orgId}:hq-app-board`, []),
  baseline(`hq:${orgId}:hq-placements`, [
    {
      family: "placement",
      id: chief.id,
      revision: hqRevision,
      value: {
        projectId: chief.id,
        appId: null,
        name: chief.name,
        kind: "mate",
        mate: { face: "", madeBy: user.id, standupRequestedBy: null },
        person: {
          mine: true,
          ownerUserId: user.id,
          entry: "operates",
          chief: "mine",
        },
      },
    },
  ]),
  quietMate(chief.id),
  baseline(`hq:${orgId}:hq-births`, []),
];

/** The whole listing of that organization, as the account's inventory admits it. */
const noMateListing: Seeds["candidates"] = {
  state: "known",
  asOf: { ordinal: 1, atMs: 0 },
  coverage: "complete",
  freshness: { kind: "live" },
  value: [
    {
      key: platform.id,
      project: platform,
      group: "unavailable",
      missingContainer: true,
      presence: "known",
    },
    { key: chief.id, project: chief, group: "unavailable", presence: "known" },
  ],
};

const colleagueId = ZeropsUserId.make("sidebar-colleague");
const colleagueMate = project("shop-ada", "Shop - Ada");
const billingProduction = project("billing-production", "Billing Production");
const sidebarProject = (
  id: string,
  name: string,
  projectId: string,
  environments: NavigationApp["environments"] = [],
): NavigationApp => ({
  id,
  name,
  projectIds: [projectId],
  environments,
  births: [],
  changes: [],
  releaseOffer: null,
});

// Billing has a place and no Mate. Shop's colleague-owned Mate disappears in Mine.
const projectDoors: ReadonlyArray<Commit> = [
  baseline(`zerops:${orgId}:projects`, [listed(colleagueMate), listed(billingProduction)]),
  ...navigationApps(
    orgId,
    [
      sidebarProject("billing", "Billing", billingProduction.id, [
        projectFixtureEnvironment(billingProduction.id, "production", "Production"),
      ]),
      sidebarProject("shop", "Shop", colleagueMate.id),
    ],
    hqRevision,
  ),
  baseline(`hq:${orgId}:hq-placements`, [
    {
      family: "placement",
      id: colleagueMate.id,
      revision: hqRevision,
      value: {
        projectId: colleagueMate.id,
        appId: "shop",
        name: colleagueMate.name,
        kind: "mate",
        mate: { face: "", madeBy: colleagueId, standupRequestedBy: null },
        person: {
          mine: false,
          ownerUserId: colleagueId,
          entry: "watches",
        },
      },
    },
  ]),
  quietMate(colleagueMate.id),
  baseline(`hq:${orgId}:hq-births`, []),
];

function fixture(
  roleCode: string,
  canCreateProjects: boolean,
  commits: ReadonlyArray<Commit> = nothing,
  candidates?: Seeds["candidates"],
): EvidenceFixture<SidebarCreateProps> {
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: "/zerops" },
    evidence: {
      viewer: {
        user,
        activeOrganization: {
          id: orgId,
          name: "Acme",
          membershipId: "sidebar-member",
          roleCode,
          canCreateProjects,
        },
      },
      account: { orgId, commits },
      ...(candidates === undefined ? {} : { atomSeeds: { candidates } }),
    },
  };
}

export const sidebarCreateFixtures = {
  offered: fixture("OWNER", true),
  "cannot-create": fixture("BASIC_USER", false),
  reader: fixture("READ_ONLY", false),
  "no-mate-offered": fixture("OWNER", true, noMate, noMateListing),
  "no-mate-cannot-create": fixture("BASIC_USER", false, noMate, noMateListing),
  "no-mate-reader": fixture("READ_ONLY", false, noMate, noMateListing),
  "project-doors": fixture("OWNER", true, projectDoors),
};
