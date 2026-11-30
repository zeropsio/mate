import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { hqDetailTarget } from "./hqDetailTarget.ts";

function seed(orgId: string, store: ReturnType<typeof makeAccountStore>) {
  const id = `${orgId}-app`;
  seedHqNavigation(store, orgId, {
    structure: {
      apps: [
        {
          id,
          name: id,
          projects: [
            { projectId: `${orgId}-mate`, name: "Wren", kind: "mate", mate: { face: "" } },
            { projectId: `${orgId}-stage`, name: "Preview", kind: "stage", mate: null },
          ],
        },
      ],
      ungrouped: [
        {
          projectId: `${orgId}-personal`,
          name: "Personal",
          mate: { face: "" },
        },
      ],
    },
  });
}

function account() {
  const store = makeAccountStore(AtomRegistry.make());
  seed("before", store);
  const target = (
    kind: "app" | "mate",
    id: string,
    shownOrgId: string | null,
    sessionOrgId = shownOrgId,
  ) => hqDetailTarget.derive(readsOfState(store.state()), { kind, id, shownOrgId, sessionOrgId });
  return { store, target };
}

// witness: packages/client-runtime/src/data/projections/hqDetailTarget.ts | if (shownOrgId === null || shownOrgId !== sessionOrgId) return null; → if (shownOrgId === null) return null;
it("PJ177: App and Mate detail reads wait when the active organisation and HQ session disagree", () => {
  const { target } = account();
  for (const [kind, id] of [
    ["app", "before-app"],
    ["mate", "before-mate"],
  ] as const) {
    expect(target(kind, id, "before", "after")).toBeNull();
    expect(target(kind, id, null)).toBeNull();
    expect(target(kind, id, "before")).toEqual({ orgId: "before", id });
  }
});

// witness: packages/client-runtime/src/data/projections/hqDetailTarget.ts | read.members(hqAppsScope(orgId)).ids.includes(id) → orgId.length > 0
it("PJ178: Switching organisations drops the old application and Mate targets and admits the new organisation's navigation", () => {
  const { store, target } = account();
  const prior = [
    ["app", "before-app"],
    ["mate", "before-mate"],
  ] as const;
  const next = [
    ["app", "after-app"],
    ["mate", "after-mate"],
  ] as const;
  for (const [kind, id] of [...prior, ...next]) expect(target(kind, id, "after")).toBeNull();
  seed("after", store);
  for (const [kind, id] of prior) expect(target(kind, id, "after")).toBeNull();
  for (const [kind, id] of next) expect(target(kind, id, "after")).toEqual({ orgId: "after", id });
});

// witness: packages/client-runtime/src/data/projections/hqDetailTarget.ts | if (placement.kind !== "known" || placement.value.mate == null) return null; → if (placement.kind !== "known") return null;
it("PJ179: Observe metadata is read for a placed Mate and withheld for a stage or an ungrouped Mate", () => {
  const { target } = account();
  expect(target("mate", "before-stage", "before")).toBeNull();
  expect(target("mate", "before-personal", "before")).toBeNull();
  expect(target("mate", "before-mate", "before")).toEqual({ orgId: "before", id: "before-mate" });
});
