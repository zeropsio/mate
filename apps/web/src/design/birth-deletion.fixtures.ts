import { ZeropsUserId } from "@t3tools/contracts";

import type states from "./birth-deletion.states";
import type { EvidenceFixture } from "./mount";

export const birthDeletionFixtures = {
  unconfirmed: {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: "/zerops" },
    evidence: {
      viewer: {
        user: { id: ZeropsUserId.make("setup-owner"), email: "owner@example.com" },
        activeOrganization: null,
      },
      account: {
        orgId: "setup-fixture",
        commits: [
          {
            kind: "baseline-commit",
            scope: "hq:setup-fixture:birth-deletions",
            generation: 0,
            via: "hq-stream",
            members: ["preview-deletion"],
            rows: [
              {
                family: "hqBirthDeletion",
                id: "preview-deletion",
                revision: { kind: "hq", incarnation: "fixture", revision: 1 },
                value: {
                  id: "preview-deletion",
                  birthId: "preview-setup",
                  outcome: "unconfirmed_setup",
                  unconfirmedSetup: ["mate_key", "zcp_service"],
                  operation: {
                    id: "preview-deletion",
                    kind: "birth_deletion",
                    phase: "accepted",
                    at: "2026-11-29T12:00:00Z",
                    acceptedAt: "2026-11-29T12:00:00Z",
                  },
                },
              },
            ],
          },
        ],
      },
    },
  },
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<Record<string, never>>>;
