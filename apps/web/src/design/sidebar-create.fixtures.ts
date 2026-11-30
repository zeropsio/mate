import { ZeropsUserId } from "@t3tools/contracts";

import type { EvidenceFixture, FlowEvidence } from "./mount";

export type SidebarCreateProps = Record<string, never>;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];

const orgId = "sidebar-fixture";
const user = { id: ZeropsUserId.make("sidebar-viewer"), email: "viewer@example.test" };
const commits: readonly Commit[] = [
  {
    kind: "baseline-commit",
    scope: `zerops:${orgId}:projects`,
    generation: 0,
    via: "zerops-read",
    members: [],
    rows: [],
  },
  ...["hq-apps", "hq-placements", "hq-births"].map((scope): Commit => ({
    kind: "baseline-commit",
    scope: `hq:${orgId}:${scope}`,
    generation: 0,
    via: "hq-stream",
    members: [],
    rows: [],
  })),
];

function fixture(
  roleCode: string,
  canCreateProjects: boolean,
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
    },
  };
}

export const sidebarCreateFixtures = {
  offered: fixture("OWNER", true),
  "cannot-create": fixture("BASIC_USER", false),
  reader: fixture("READ_ONLY", false),
};
