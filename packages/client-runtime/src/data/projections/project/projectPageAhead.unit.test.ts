import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import type { UsageReport } from "@t3tools/contracts";
import { ORG } from "../../__fixtures__/account.ts";
import { seedHqNavigation } from "../../__fixtures__/hqNavigation.ts";
import { agentUsageId, agentUsageOwner, agentUsageScope } from "../../families/agentUsage.ts";
import { ROUTE_PROJECT } from "../../families/project.ts";
import { makeAccountStore, readsOfState } from "../../store.ts";
import { tokenSpendQuery } from "../projectSpend.ts";
import { projectPageAhead } from "./index.ts";

const TOKENS = agentUsageOwner(tokenSpendQuery("shop", "2026-12-25", "UTC"));

// witness: packages/client-runtime/src/data/projections/project/projectPageAhead.ts | (ended ?? []) → []
it("PD-PAGE-AHEAD: A project's own page asks for its projects' own rows and cost as soon as HQ names them, the deleted ones' with HQ's report, and for no other project's; breaks: its people wait for the organization's whole list and its cost for the page's first drawing", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const asked = () =>
    projectPageAhead.demand?.(readsOfState(store.state()), {
      orgId: ORG,
      appId: "shop",
      openedAt: Date.parse("2026-12-25T10:00:00.000Z"),
      timeZone: "UTC",
    });
  expect(asked()).toEqual([]);
  const app = (id: string, projectId: string) => ({
    id,
    name: id,
    projects: [{ projectId, kind: "production" as const, mate: null }],
  });
  seedHqNavigation(store, ORG, {
    structure: { apps: [app("shop", "p1"), app("other", "p2")], ungrouped: [] },
  });
  const named = [
    { family: "agentUsage", ownerId: TOKENS },
    { family: "project", listing: ROUTE_PROJECT, ownerId: "p1" },
    { family: "projectSpend", ownerId: "p1" },
  ];
  expect(asked()).toEqual(named);
  const id = agentUsageId(ORG, TOKENS);
  store.dispatch({
    kind: "baseline-commit",
    scope: agentUsageScope(ORG, TOKENS),
    generation: 0,
    via: "hq-stream",
    members: [id],
    rows: [
      {
        family: "agentUsage",
        id,
        value: { ended: [{ projectId: "gone", kind: "stage" }] } as unknown as UsageReport,
        revision: { kind: "hq", incarnation: "hq", revision: 1 },
      },
    ],
  });
  expect(asked()).toEqual([...named, { family: "projectSpend", ownerId: "gone" }]);
  store.close();
});
