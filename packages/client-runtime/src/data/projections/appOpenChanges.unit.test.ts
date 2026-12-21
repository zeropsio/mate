import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { automaticChangeRecords } from "../../zerops/__fixtures__/changeNotices.ts";
import { ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { makeAccountStore } from "../store.ts";
import { appOpenChanges } from "./appOpenChanges.ts";

const { accepted, merged } = automaticChangeRecords;
const open = { ...accepted, state: "open", number: merged.number + 1 } as const;

// witness: packages/client-runtime/src/data/projections/appOpenChanges.ts |     if (openChangesListed(read, orgId)) return undefined; →     if (openChangesListed(read, orgId) || true) return undefined;
it("PJ-OPENCHANGES-AHEAD: Until HQ's navigation is read, an application's open changes are the open ones of its held detail, each as navigation's row says it, and from navigation's first answer on they are its own alone; breaks: on a cold load a Draft's card comes 0.8 s after its conversation and pushes the words 212 px up, or a change navigation no longer lists reads open", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const scope = hqAppDetailScope(ORG, "shop");
  const read = () =>
    registry.get(store.data.project(appOpenChanges, { orgId: ORG, appId: "shop" }));
  expect(read()).toBeUndefined();

  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, event, now: 0 });
  store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: "hq-stream",
    members: ["shop/changes"],
    rows: [
      {
        family: "hqAppDetail",
        id: "shop/changes",
        revision: { kind: "hq", incarnation: "i", revision: 1 },
        value: { kind: "changes", value: [merged, open], unread: 0 },
      },
    ],
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
  const [repo] = open.repos;
  expect(read()).toMatchObject([
    {
      number: open.number,
      repos: [{ repo: repo?.repo, hasHead: true }],
      acceptedVersion: { heads: { [repo?.repo ?? ""]: open.acceptedVersion?.repos[0]?.head } },
    },
  ]);

  seedHqNavigation(store, ORG, {
    structure: { apps: [{ id: "shop", name: "Shop", projects: [] }], ungrouped: [] },
    changes: { shop: [] },
  });
  expect(read()).toEqual([]);
  registry.dispose();
});
