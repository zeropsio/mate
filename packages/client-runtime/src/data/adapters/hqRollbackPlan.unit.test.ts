import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { HqError, makeHqApi } from "../../zerops/hq/client.ts";
import { rollbackPlanLink } from "../families/hqRollbackPlan.ts";
import { rollbackPlan } from "../projections/hqRollbackPlan.ts";
import { streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeRollbackPlans } from "./hqRollbackPlan.ts";

// witness: packages/client-runtime/src/zerops/hq/client.ts | rollbackPlan: async (appId, tag, signal) => → rollbackPlan: async (appId, { length: tag }, signal) =>
it("AD-ROLLBACKPLAN: A roll back's plan is asked of HQ without starting the roll back, and what HQ answers is what its sheet reads; breaks: opening Roll back releases to production", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const asked: Array<string> = [];
  const plan = {
    basis: "rb1.plan",
    leftByHand: ["worker"],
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

// witness: packages/client-runtime/src/data/projections/hqRollbackPlan.ts | fact.kind === "known" && scope.phase === "live" → fact.kind === "known"
it("AD-RB-NEW-PLAN: Reopening the same target holds its old plan until HQ answers again, even if another target answers first", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const key = { orgId: "org", appId: "app", tag: "v1.0.1" };
  const other = { ...key, tag: "v1.0.0" };
  const empty = { operations: [], containers: [] };
  const next = { ...empty, leftByHand: ["api"], basis: "rb1.next" };
  const former = Promise.withResolvers<typeof empty>();
  const fresh = Promise.withResolvers<typeof next>();
  let attempt = 0;
  const plans = makeRollbackPlans({
    store,
    api: {
      rollbackPlan: async (_, tag) => {
        if (tag === other.tag) return former.promise;
        switch (++attempt) {
          case 1:
            return empty;
          case 2:
            return fresh.promise;
          case 3:
            throw new HqError({
              kind: "refused",
              code: "conflict",
              reason: "nothing_to_change",
              message: "Refused",
            });
          default:
            return empty;
        }
      },
    },
  });
  const read = (target = key) => rollbackPlan.derive(readsOfState(store.state()), target);
  const until = (target: typeof key, state: "known" | "failed") =>
    new Promise<void>((resolve) => {
      const stop = store.subscribe(() => {
        if (read(target).state !== state) return;
        stop();
        resolve();
      });
    });
  try {
    const ready = until(key, "known");
    const release = plans.demand(key);
    await ready;
    release();
    const previous = until(other, "known");
    plans.demand(other);
    plans.demand(key);
    expect(read().state).toBe("reading");
    former.resolve(empty);
    await previous;
    expect(read().state).toBe("reading");
    const updated = until(key, "known");
    fresh.resolve(next);
    await updated;
    expect(read()).toEqual({ state: "known", plan: next });
    const refused = until(key, "failed");
    plans.again(key);
    await refused;
    expect(read()).toMatchObject({ state: "failed", fault: { reason: "nothing_to_change" } });
    const retried = until(key, "known");
    plans.again(key);
    await retried;
    expect(read()).toEqual({ state: "known", plan: empty });
  } finally {
    plans.close();
    store.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqGitCredentialReads.ts |   return { outcome: "transient", message }; →   return { outcome: "definitive-refusal", message };
it("AD-RB-RETURNS: A roll back held because HQ did not answer is ready by itself once HQ does; breaks: Production is broken and its roll back stands held until somebody presses Retry", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const key = { orgId: "org", appId: "app", tag: "v1.0.1" };
  const plan = { operations: [], containers: [], basis: "rb1.plan" };
  let attempt = 0;
  const plans = makeRollbackPlans({
    store,
    api: {
      rollbackPlan: async () => {
        if (++attempt < 3)
          throw new HqError({ kind: "unavailable", code: "network", message: "HQ is restarting" });
        return plan;
      },
    },
  });
  const read = () => rollbackPlan.derive(readsOfState(store.state()), key);
  try {
    const known = new Promise<void>((resolve) => {
      const stop = store.subscribe(() => {
        const { phase } = streamOf(store.state(), rollbackPlanLink(key));
        if (read().state !== "known" && phase !== "refused") return;
        stop();
        resolve();
      });
    });
    plans.demand(key);
    await known;
    expect(read()).toEqual({ state: "known", plan });
    expect(attempt).toBe(3);
  } finally {
    plans.close();
    store.close();
    registry.dispose();
  }
});
