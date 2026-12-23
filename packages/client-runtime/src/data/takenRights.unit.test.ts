import { EnvironmentId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { fixtureOrganization } from "./__fixtures__/account.ts";
import { seedHqNavigation, type SeededHq } from "./__fixtures__/hqNavigation.ts";
import { followTakenRights } from "./accountRuntime/takenRights.ts";
import { accountReadsAtom } from "./reads.ts";
import { makeAccountStore } from "./store.ts";

const ORG = "orchard";

/** Two Mates as HQ names them to the person, who may enter each of them so. */
const navigation = (entry: "operates" | "watches" | "none"): SeededHq => {
  const mate = (projectId: string) => ({
    presence: { online: true, since: "2026-10-14T00:00:00Z", overview: "live" as const },
    identity: { environmentId: EnvironmentId.make(`${projectId}-env`), serverVersion: "1" },
  });
  return {
    mates: { ada: mate("ada"), opal: mate("opal") },
    person: { mine: false, ownerUserId: null, waitsOnViewer: false, unseen: null, entry },
  };
};

// witness: packages/client-runtime/src/data/accountRuntime/takenRights.ts | const before = held.orgId === frame.orgId ? (held.open ?? {}) : {}; → const before: Record<string, string> = {};
it("ST-TAKENRIGHT: A Mate HQ let the person open and now does not is told by its environment, and HQ going away takes nothing; breaks: words of a conversation left or read ahead stay in the tab after the right to read them is taken", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  const taken: string[] = [];
  const stop = followTakenRights(registry, (environmentId) => void taken.push(environmentId));
  seedHqNavigation(store, ORG, navigation("operates"));
  seedHqNavigation(store, ORG, navigation("watches"));
  seedHqNavigation(store, ORG, { ...navigation("watches"), live: false });
  expect(taken).toEqual([]);
  seedHqNavigation(store, ORG, navigation("none"));
  expect(taken.toSorted()).toEqual(["ada-env", "opal-env"]);
  stop();
  store.close();
  registry.dispose();
});
