import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { ORG } from "../../__fixtures__/account.ts";
import { seedHqNavigation } from "../../__fixtures__/hqNavigation.ts";
import { ROUTE_PROJECT } from "../../families/project.ts";
import { makeAccountStore, readsOfState } from "../../store.ts";
import { projectPageAhead } from "./index.ts";

// witness: packages/client-runtime/src/data/projections/project/projectPageAhead.ts | listing: ROUTE_PROJECT, ownerId → listing: ROUTE_PROJECT, ownerId: key.appId
it("PD-PAGE-AHEAD: A project's own page asks for its projects' own rows and spend as soon as HQ names them, and for no other project's; breaks: its people wait for the organization's whole list and its cost for the page's first drawing", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const asked = () =>
    projectPageAhead.demand?.(readsOfState(store.state()), { orgId: ORG, appId: "shop" });
  expect(asked()).toEqual([]);
  const app = (id: string, projectId: string) => ({
    id,
    name: id,
    projects: [{ projectId, kind: "production" as const, mate: null }],
  });
  seedHqNavigation(store, ORG, {
    structure: { apps: [app("shop", "p1"), app("other", "p2")], ungrouped: [] },
  });
  expect(asked()).toEqual([
    { family: "project", listing: ROUTE_PROJECT, ownerId: "p1" },
    { family: "projectSpend", ownerId: "p1" },
  ]);
  store.close();
});
