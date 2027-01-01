import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { PRESS_UNCONFIRMED } from "../zerops/hq/projectPress.ts";
import { projectPress } from "../zerops/hq/projectPress.ts";
import { hqAppDeploysScope, hqStructuresScope, placementsScope } from "./families/hqNavigation.ts";
import type { AccountPress, ScopeKey } from "./model.ts";
import type { AccountInput } from "./reducer.ts";
import { makeAccountStore } from "./store.ts";

const ORG = "org";
const row = (
  store: ReturnType<typeof makeAccountStore>,
  family: string,
  id: string,
  value: unknown,
  scope: ScopeKey,
) =>
  void store.dispatch({
    kind: "delivery",
    via: "push",
    scopes: [{ scope, generation: 0 }],
    reset: true,
    rows: [{ family, id, value, revision: { kind: "hq", incarnation: 1, version: 1 } }],
    removals: [],
  } as unknown as AccountInput);
const app = {
  may: [
    { act: "app_deletion" },
    { act: "add_mate", not: "member", line: "An Admin adds Mates." },
    { act: "add_stage" },
  ],
  births: [],
};
function shop() {
  const store = makeAccountStore(AtomRegistry.make());
  for (const scope of [hqStructuresScope(ORG), placementsScope(ORG), hqAppDeploysScope(ORG)])
    store.dispatch({
      kind: "stream",
      key: scope,
      now: 0,
      event: { kind: "demand", demanded: true },
    } as AccountInput);
  row(store, "hqStructure", "shop", app, hqStructuresScope(ORG));
  row(
    store,
    "placement",
    "p-1",
    { may: [], mate: { may: [{ act: "mate_deletion" }] } },
    placementsScope(ORG),
  );
  return store;
}
const read = (store: ReturnType<typeof shop>, family: "hqStructure" | "placement", id: string) => {
  const registry = AtomRegistry.make();
  const fact = registry.get(store.data.fact(family, id));
  if (fact.kind !== "known") throw new Error(fact.kind);
  return fact.value as typeof app & { mate: typeof app };
};
const hold = (store: ReturnType<typeof shop>, requestId: string, press: AccountPress | null) =>
  store.dispatch({ kind: "held-press", requestId, press });
const held = { kind: "held", why: PRESS_UNCONFIRMED };

// witness: packages/client-runtime/src/data/heldPresses.ts | if (answer.kind === "absent") continue; →
it("ST-PRESS-CARD: A project's deletion nobody has answered holds each of its presses the reader has, on the project alone, and leaves what is not theirs; breaks: Delete can be pressed twice, or a press they may not make appears", () => {
  const store = shop();
  hold(store, "d1", { kind: "start-app-deletion", at: { orgId: ORG, appId: "shop" } });
  const card = read(store, "hqStructure", "shop");
  expect(projectPress(card, "app_deletion")).toEqual(held);
  expect(projectPress(card, "add_stage")).toEqual(held);
  expect(projectPress(card, "add_mate")).toEqual({ kind: "absent", why: "An Admin adds Mates." });
  expect(projectPress(read(store, "placement", "p-1").mate, "mate_deletion")).toEqual({
    kind: "offered",
  });
  hold(store, "d1", null);
  expect(read(store, "hqStructure", "shop")).toBe(app);
});

// witness: packages/client-runtime/src/data/heldPresses.ts | : { act, not: PROJECT_REFUSED, line: press.refused }, → : { act, line: press.refused },
it("ST-PRESS-REFUSED: A press HQ refused after its answer was lost is offered again with HQ's reason beside it, and a second one still unanswered holds it; breaks: the refusal is never told, or two answers fight", () => {
  const store = shop();
  const mate = { kind: "start-mate-deletion", at: { orgId: ORG, projectId: "p-1" } } as const;
  hold(store, "m1", { ...mate, refused: "A Mate still works here." });
  const answer = () => projectPress(read(store, "placement", "p-1").mate, "mate_deletion");
  expect(answer()).toEqual({ kind: "offered", refused: "A Mate still works here." });
  hold(store, "m2", mate);
  expect(answer()).toEqual(held);
  expect(read(store, "placement", "p-1")).toBe(read(store, "placement", "p-1"));
});

// witness: packages/client-runtime/src/data/heldPresses.ts | (at.environmentId !== undefined && place.environmentId === at.environmentId) → place.id === at.environmentId
it("ST-PRESS-STAGE: A Stage's removal nobody has answered holds Remove on that Stage, which HQ's list names by its project and the press by its own record, and on no other; breaks: a Stage's Remove can be pressed twice and its page never says the first is not confirmed", () => {
  const store = shop();
  const stage = (id: string, environmentId: string) => ({
    id,
    environmentId,
    may: [{ act: "stage_removal" }],
  });
  const environments = [stage("p-1", "env-1"), stage("p-2", "env-2")];
  row(store, "hqAppDeploys", "shop", { environments }, hqAppDeploysScope(ORG));
  hold(store, "s1", {
    kind: "start-stage-removal",
    at: { orgId: ORG, appId: "shop", environmentId: "env-1" },
  });
  const fact = AtomRegistry.make().get(store.data.fact("hqAppDeploys", "shop"));
  if (fact.kind !== "known") throw new Error(fact.kind);
  expect(
    fact.value.environments?.map((place) =>
      projectPress(place as unknown as typeof app, "stage_removal"),
    ),
  ).toEqual([held, { kind: "offered" }]);
});
