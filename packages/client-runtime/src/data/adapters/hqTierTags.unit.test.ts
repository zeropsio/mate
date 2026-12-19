import { expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";
import type { HqTierTags } from "@t3tools/shared/hqTierTags";
import { HqError } from "../../zerops/hq/client.ts";
import { orgTierTags } from "../projections/hqTierTags.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeTierTags } from "./hqTierTags.ts";

type TierTagsApi = Parameters<typeof makeTierTags>[0]["api"];
const ORG = { orgId: "v1" };
const HELD: HqTierTags = {
  auto: true,
  stage: "stage",
  production: "production",
  setAt: null,
  setBy: null,
};

function account(api: TierTagsApi) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  let id = 0;
  const host = makeTierTags({ store, api, makeId: () => `v-request-${++id}` });
  return {
    host,
    read: () => orgTierTags.derive(readsOfState(store.state()), ORG),
    /** Resolves once `ready` holds of what the account holds. */
    until: (ready: () => boolean) =>
      new Promise<void>((resolve) => {
        const stop = store.subscribe(() => check());
        const check = () => {
          if (ready()) {
            stop();
            resolve();
          }
        };
        check();
      }),
    close: () => {
      host.close();
      registry.dispose();
    },
  };
}

// witness: packages/client-runtime/src/data/adapters/hqTierTags.ts | answered: (answer) => reads.answered(spec({ orgId }), answer), → answered: () => {},
it("AD-TIER-TAGS: The organization's tier tags HQ answers a save with are the setting shown, and a refused save keeps what HQ holds with HQ's words", async () => {
  const kept: HqTierTags = { auto: false, stage: "v2", production: "v3", setAt: "v4", setBy: "v5" };
  let refuse = false;
  const hq = account({
    tierTags: async () => HELD,
    setTierTags: async () => {
      if (refuse)
        throw new HqError({
          kind: "refused",
          code: "invalid",
          reason: "tags_same",
          message: "Stage and production need different words.",
        });
      return kept;
    },
  });
  const stop = hq.host.demand(ORG);
  await hq.until(() => hq.read().tags.state === "known");
  expect(hq.read().tags).toEqual({ state: "known", tags: HELD, stale: false });

  await hq.host.save(ORG, { auto: false, stage: "v2", production: "v3" });
  expect(hq.read()).toEqual({
    tags: { state: "known", tags: kept, stale: false },
    action: { kind: "done", verb: "save" },
  });

  refuse = true;
  await hq.host.save(ORG, { auto: false, stage: "v6", production: "v6" });
  const after = hq.read();
  expect(after.tags).toEqual({ state: "known", tags: kept, stale: false });
  expect(after.action).toMatchObject({
    kind: "failed",
    words: "Stage and production need different words.",
  });
  stop();
  hq.close();
});
