import { ZeropsUserId } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { UsagePage } from "~/components/usage/UsagePage";

import type { EvidenceFixture } from "./mount";
import type states from "./usage.states";

const totals = {
  tokens: "120",
  uncachedInput: "100",
  cachedInput: "0",
  cacheCreation: "0",
  output: "20",
  reasoning: "0",
  records: "1",
  unknownComponents: "0",
};

export const usageFixtures = {
  "costs-hidden": {
    kind: "evidence",
    props: { scope: {}, onScopeChange: () => {} },
    route: { path: "/usage", entry: "/usage" },
    evidence: {
      viewer: {
        user: { id: ZeropsUserId.make("usage-viewer"), email: "viewer@example.com" },
        activeOrganization: null,
      },
      account: {
        orgId: "usage-fixture",
        commits: [],
        usageReport: {
          generation: { accounting: "1", access: "0".repeat(64), pricing: "design" },
          exactSince: "2026-11-29T00:00:00Z",
          basis: "recorded-provider-usage-current-owner-and-app",
          state: "complete",
          coverage: [],
          coverageMore: false,
          totals,
          pricing: {
            basis: "automatic-api-equivalent-estimate",
            revision: "design",
            costUsdNanos: null,
            pricedModelEntries: "0",
            unpricedModelEntries: "0",
          },
          groups: [],
          groupsMore: false,
          detail: [],
          next: null,
        },
      },
    },
  },
} satisfies Record<
  (typeof states.states)[number]["id"],
  EvidenceFixture<ComponentProps<typeof UsagePage>>
>;
