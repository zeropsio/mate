import { ZeropsUserId } from "@t3tools/contracts";

import { QUINN_STOPPED_APP } from "./comingMenuFixtures";
import type { EvidenceFixture } from "./mount";

const orgId = "coming-fixture";
const [birth] = QUINN_STOPPED_APP.births;

export const stopped: EvidenceFixture<{ readonly birthId: string }> = {
  kind: "evidence",
  props: { birthId: birth.id },
  evidence: {
    viewer: {
      user: { id: ZeropsUserId.make("u-harness"), email: "viewer@example.test" },
      activeOrganization: {
        id: orgId,
        name: "Acme",
        membershipId: "coming-member",
        roleCode: "BASIC_USER",
        canCreateProjects: false,
      },
    },
    account: {
      orgId,
      commits: [
        {
          kind: "baseline-commit",
          scope: `hq:${orgId}:hq-apps`,
          generation: 0,
          via: "hq-stream",
          members: [QUINN_STOPPED_APP.id],
          rows: [
            {
              family: "hqApp",
              id: QUINN_STOPPED_APP.id,
              value: QUINN_STOPPED_APP,
              revision: { kind: "hq", incarnation: "fixture", revision: 1 },
            },
          ],
        },
      ],
    },
  },
};
