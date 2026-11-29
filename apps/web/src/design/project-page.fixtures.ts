import { ZeropsUserId } from "@t3tools/contracts";

import type { EvidenceFixture, FlowEvidence } from "./mount";

export interface ProjectPageProps {
  readonly groupId: string;
}
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];

const orgId = "project-page-fixture";
const groupId = "project-page-app";
const user = { id: ZeropsUserId.make("project-page-viewer"), email: "viewer@example.test" };
/** The organization's lists, each read once and empty: the project is not among them. */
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

const noAccess: EvidenceFixture<ProjectPageProps> = {
  kind: "evidence",
  props: { groupId },
  route: { path: "/group/$groupId/flow", entry: `/group/${groupId}/flow` },
  evidence: {
    viewer: {
      user,
      activeOrganization: {
        id: orgId,
        name: "Acme",
        membershipId: "project-page-member",
        roleCode: "OWNER",
        canCreateProjects: true,
      },
    },
    account: { orgId, commits },
  },
};

export const projectPageFixtures = { "no-access": noAccess };
