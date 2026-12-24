import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { makeHqApi } from "../../zerops/hq/client.ts";
import { rollbackPlan } from "../projections/hqRollbackPlan.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeRollbackPlans } from "./hqRollbackPlan.ts";

// witness: packages/client-runtime/src/zerops/hq/client.ts | rollbackPlan: async (appId, tag, signal) => → rollbackPlan: async (appId, { length: tag }, signal) =>
it("AD-ROLLBACKPLAN: A roll back's plan is asked of HQ without starting the roll back, and what HQ answers is what its sheet reads; breaks: opening Roll back releases to production", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const asked: Array<string> = [];
  const plan = {
    operations: [
      {
        kind: "settings",
        service: "app",
        changes: [{ field: "maxContainers", from: 4, to: 1 }],
        line: "one",
      },
    ],
    containers: [{ service: "app", containers: "one", because: "it keeps uploads" }],
  };
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: "org",
    fetch: (input, init) => {
      asked.push(`${init?.method ?? "GET"} ${String(input)}`);
      return Promise.resolve(new Response(JSON.stringify(plan), { status: 200 }));
    },
    accessToken: () => Promise.reject(new Error("no door")),
    openSocket: () => {
      throw new Error("no socket");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });
  const plans = makeRollbackPlans({ store, api });
  const key = { orgId: "org", appId: "shop", tag: "v0.1.55" };
  const read = () => rollbackPlan.derive(readsOfState(store.state()), key);
  try {
    expect(read()).toEqual({ state: "reading" });
    const known = new Promise<void>((resolve) => {
      const stop = store.subscribe(() => {
        if (read().state === "reading") return;
        stop();
        resolve();
      });
    });
    plans.demand(key);
    await known;
    expect(asked).toEqual(["GET https://hq.invalid/api/apps/shop/releases/v0.1.55/rollback"]);
    expect(read()).toEqual({ state: "known", plan });
  } finally {
    plans.close();
    store.close();
    registry.dispose();
  }
});
