import { ZeropsUserId } from "@t3tools/contracts";

import type states from "./mate-recovery.states";
import type { EvidenceFixture } from "./mount";

const orgId = "recovery-fixture";
const projectId = "acme-shop";
const serviceId = "zcp";
const requestId = "restart-fen";
const processId = "restart-process";
const origin = `restart-confirmation:${orgId}/${projectId}`;

export const mateRecoveryFixtures = {
  restarted: {
    kind: "evidence",
    props: {},
    route: { path: "/mate/$projectId", entry: `/mate/${projectId}` },
    evidence: {
      viewer: {
        user: { id: ZeropsUserId.make("recovery-owner"), email: "owner@example.com" },
        activeOrganization: null,
      },
      account: {
        orgId,
        recoveryInvocations: [
          {
            requestId,
            origin,
            slot: `${origin}/restart/${serviceId}`,
            orgId,
            projectId,
            serviceId,
            name: "Fen",
            action: "restart",
          },
        ],
        commits: [
          {
            kind: "operation-recorded",
            requestId,
            intent: { kind: "mate-restart", orgId, projectId, serviceId },
          },
          {
            kind: "operation-receipt",
            receipt: {
              requestId,
              operationId: processId,
              executor: "zerops",
              affected: [{ family: "process", id: processId }],
              handles: [processId],
              acceptance: { kind: "accepted" },
              outcome: { kind: "pending" },
            },
          },
          {
            kind: "baseline-commit",
            scope: `zerops:${orgId}:history:${projectId}`,
            generation: 0,
            via: "zerops-read",
            members: [processId],
            rows: [
              {
                family: "process",
                id: processId,
                revision: { kind: "zerops", version: 1 },
                value: {
                  id: processId,
                  projectId,
                  serviceStackIds: [serviceId],
                  actionName: "stack.restart",
                  status: "FINISHED",
                  created: "2026-11-29T12:00:00Z",
                  finished: "2026-11-29T12:00:14Z",
                },
              },
            ],
          },
        ],
      },
    },
  },
} satisfies Record<(typeof states.states)[number]["id"], EvidenceFixture<Record<string, never>>>;
