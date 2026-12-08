import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { ORG } from "../__fixtures__/account.ts";
import { hqAppsScope, type HqAppValue } from "../families/hqNavigation.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { projectPlaces } from "./project/index.ts";

const appId = "shop";
const scope = hqAppsScope(ORG);
const event = (store: AccountStore, streamEvent: StreamEvent) =>
  store.dispatch({ kind: "stream", key: scope, now: 0, event: streamEvent });

const environment = (
  id: string,
  tier: "stage" | "production",
  order: number,
  sources: ReadonlyArray<string> = ["main"],
) => ({
  id: HqEnvironmentId.make(id),
  name: id,
  tier,
  target: { kind: "zerops" as const, projectId: ProjectId.make(id) },
  jobs: [],
  sources: [...sources],
  order,
  keyHeld: true,
  keyInvalid: false,
  birth: null,
  release: null,
});

function placesOf(environments: NonNullable<HqAppValue["environments"]> | "untold") {
  const store = makeAccountStore(AtomRegistry.make());
  event(store, { kind: "demand", demanded: true });
  event(store, { kind: "attempt" });
  event(store, { kind: "handshake" });
  if (environments !== "untold") {
    const app = {
      id: appId,
      name: "Shop",
      createdAt: "2026-12-08T08:00:00Z",
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: [],
      environments,
    } satisfies HqAppValue;
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "hq-stream",
      members: [appId],
      rows: [
        {
          family: "hqApp",
          id: appId,
          revision: { kind: "hq", incarnation: "test", revision: 1 },
          value: app,
        },
      ],
    });
    event(store, { kind: "baseline-committed" });
  }
  return projectPlaces.derive(readsOfState(store.state()), { orgId: ORG, appId });
}

// witness: packages/client-runtime/src/data/projections/project/places.ts | const delivered = [...environments].sort((left, right) => left.order - right.order); → const delivered = [...environments];
it("PJ266: A project's places are Dev, then each Stage in HQ's declared order, then Production, whatever order HQ lists them in; breaks: Production or a later Stage stands above the Stage that feeds it", () => {
  const { read, places } = placesOf([
    environment("live", "production", 3),
    environment("demo", "stage", 2),
    environment("qa", "stage", 1),
  ]);
  expect(read).toBe("answered");
  expect(places.map((place) => (place.kind === "dev" ? "dev" : place.environmentId))).toEqual([
    "dev",
    "qa",
    "demo",
    "live",
  ]);
  expect(placesOf("untold")).toEqual({ read: "unread", places: [], delivered: [] });
});

// witness: packages/client-runtime/src/data/projections/project/places.ts | environment.sources.includes("main") ? [stage] : [] → [stage]
it("PJ282: Where a merged change is delivered is each Stage that builds main, in HQ's order, then Production; a Stage that builds another branch is not one; breaks: Merge promises a Stage build where that Stage never receives main", () => {
  const { delivered } = placesOf([
    environment("live", "production", 4, ["release"]),
    environment("beta", "stage", 3, ["beta"]),
    environment("demo", "stage", 2),
    environment("qa", "stage", 1, ["main", "beta"]),
  ]);
  expect(delivered.map((place) => (place.kind === "dev" ? "dev" : place.environmentId))).toEqual([
    "qa",
    "demo",
    "live",
  ]);
});
