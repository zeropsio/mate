import { ZeropsUserId } from "@t3tools/contracts";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import { navigationApps, type NavigationApp } from "./navigation-apps.fixtures";

export type AddMateProps = Record<string, never>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = NonNullable<Baseline["rows"]>[number];

const orgId = "add-mate-fixture";
const at = "2026-11-25T12:00:00Z";
const user = { id: ZeropsUserId.make("add-mate-viewer"), email: "viewer@example.test" };
const hqRevision = { kind: "hq", incarnation: "add-mate-fixture", revision: 1 } as const;
const zeropsRevision = { kind: "zerops", version: 1 } as const;

const baseline = (scope: Baseline["scope"], rows: ReadonlyArray<Row>): Baseline => ({
  kind: "baseline-commit",
  scope,
  generation: 0,
  via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
  members: rows.map(({ id }) => id),
  rows,
});

const app = (id: string, name: string, projectIds: ReadonlyArray<string>): NavigationApp => ({
  id,
  name,
  createdAt: at,
  contents: { empty: projectIds.length === 0, deletingProjectIds: [] },
  environments: [],
  births: [],
  changes: [],
  releaseOffer: null,
  projectIds,
});

const shopMate = {
  id: "shop-mate",
  name: "Shop - Ada",
  clientId: orgId,
  status: "ACTIVE" as const,
  tagList: ["mate"],
};
const importYaml =
  "services:\n  - hostname: app\n    type: nodejs@22\n  - hostname: db\n    type: postgresql@16\n    mode: NON_HA\n";

const recipe = (appId: string): Baseline =>
  baseline(`hq:${orgId}:hq-app-detail:${appId}`, [
    {
      family: "hqAppDetail",
      id: `${appId}/recipe:mate`,
      value: {
        kind: "recipe",
        value: {
          state: "present",
          mainHead: "0123456789abcdef0123456789abcdef01234567",
          importYaml,
          tierFacts: {
            corePackage: "LIGHT",
            services: [
              { hostname: "app", type: "nodejs@22", role: "managed", available: false, copies: 1 },
              {
                hostname: "db",
                type: "postgresql@16",
                role: "managed",
                available: false,
                copies: 1,
              },
            ],
          },
        },
      },
      revision: hqRevision,
    },
  ]);

/** An organization with a project whose Mates are gone and one a Mate works in, its `shop` more. */
const commitsWith = (shop: Partial<NavigationApp>): ReadonlyArray<Commit> => [
  baseline(`zerops:${orgId}:organization-user:${orgId}`, [
    {
      family: "organizationUser",
      id: orgId,
      value: {
        ...user,
        clientUserList: [
          {
            id: "add-mate-member",
            clientId: orgId,
            status: "ACTIVE",
            roleCode: "OWNER",
            canCreateProjects: true,
          },
        ],
      },
      revision: zeropsRevision,
    },
  ]),
  baseline(`zerops:${orgId}:projects`, [
    { family: "project", id: shopMate.id, value: shopMate, revision: zeropsRevision },
  ]),
  baseline(`hq:${orgId}:hq-organization`, [
    {
      family: "hqOrganization",
      id: orgId,
      value: {
        build: "dev",
        viewer: { firstSignedInAt: null, founder: false },
        ungroupedMates: [],
      },
      revision: hqRevision,
    },
  ]),
  ...navigationApps(
    orgId,
    [app("kept", "Billing", []), { ...app("shop", "Shop", [shopMate.id]), ...shop }],
    hqRevision,
  ),
  baseline(`hq:${orgId}:hq-placements`, [
    {
      family: "placement",
      id: shopMate.id,
      value: {
        projectId: shopMate.id,
        appId: "shop",
        kind: "mate",
        mate: { face: "Ada", madeBy: null, standupRequestedBy: null },
      },
      revision: hqRevision,
    },
  ]),
  baseline(`hq:${orgId}:hq-births`, []),
  recipe("kept"),
  recipe("shop"),
];

/** The organization as its Owner reads it: Billing, with no Mate, and Shop, with one. */
export const organizationWith = (shop: Partial<NavigationApp>): FlowEvidence => ({
  viewer: {
    user,
    activeOrganization: {
      id: orgId,
      name: "Acme",
      membershipId: "add-mate-member",
      roleCode: "OWNER",
      canCreateProjects: true,
    },
  },
  account: { orgId, commits: commitsWith(shop) },
});
export const organizationEvidence = organizationWith({});

const fixture = (addMateTo: string): EvidenceFixture<AddMateProps> => ({
  kind: "evidence",
  props: {},
  evidence: { ...organizationEvidence, addMateTo },
});

export const addMateFixtures = { kept: fixture("kept"), drawn: fixture("shop") };
