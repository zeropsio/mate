import { AtomRegistry } from "effect/reactivity";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { pressOn } from "./projectPress.ts";
import { expect, it } from "vite-plus/test";

import { projectPress } from "../../zerops/hq/projectPress.ts";
import type { HqOperation } from "../../zerops/hq/client.ts";
import { environmentNameOf, placeBeingRemoved } from "./project/stagesBeingRemoved.ts";

const AT = "2026-12-20T13:00:00Z";
const operation = (kind: string, more: Partial<HqOperation> = {}): HqOperation => ({
  id: `op-${kind}`,
  kind,
  phase: "running",
  at: AT,
  acceptedAt: AT,
  ...more,
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |   return project?.kind === "known" ? nameUnderApp(project.value.name, appName) : entry.name; →   return entry.name;
it("PJ-CHANGE-NAME: A held dialog and the menu name the other place as its page heads it, its Zerops project's name under the application, and HQ's own name only while that project is untold; breaks: the dialog says Removing Stage-2 beside a page and a list that say Stage 2", () => {
  const read = {
    fact: (_kind: string, id: string) =>
      id === "p-s2" ? { kind: "known", value: { name: "txt - Stage 2" } } : { kind: "unknown" },
  } as never;
  const entry = (projectId: string) => ({
    name: "stage-2",
    target: { kind: "zerops", projectId },
  });
  expect({
    told: environmentNameOf(read, entry("p-s2"), "txt"),
    untold: environmentNameOf(read, entry("p-none"), "txt"),
  }).toEqual({ told: "Stage 2", untold: "stage-2" });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |   return projectId !== undefined && projectBeingDeleted(read, projectId); →   return false;
it("PJ-REMOVING-TILL-GONE: A Stage or Production is being removed from HQ's removal until Zerops' project is gone, also after HQ's removal ended at project_gone while Zerops still deletes; breaks: its row reads Unknown · project Deleting and the menu's mark goes out before the place does (walk of 12-20 on web 1591)", () => {
  const read = {
    fact: (_kind: string, id: string) =>
      id === "p-deleting"
        ? { kind: "known", value: { name: "txt - Stage 3", status: "DELETING" } }
        : { kind: "known", value: { name: "txt - Stage 2", status: "ACTIVE" } },
  } as never;
  const entry = (projectId: string, more: object = {}) => ({
    tier: "stage",
    target: { kind: "zerops", projectId },
    ...more,
  });
  expect({
    hq: placeBeingRemoved(read, entry("p-active", { operation: operation("stage_removal") })),
    zerops: placeBeingRemoved(read, entry("p-deleting")),
    calm: placeBeingRemoved(read, entry("p-active")),
    dev: placeBeingRemoved(read, { ...entry("p-deleting"), tier: "dev" }),
  }).toEqual({ hq: true, zerops: true, calm: false, dev: false });
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | answer.not === "") return UNREAD_PRESS; → answer.not === "") return { kind: "offered" };
it("PJ-WEB-UNKNOWN: Without a current answer Delete stays shut", () => {
  const grant = { act: "app_deletion" };
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const apps = [{ id: "shop", name: "Shop", projects: [], may: [grant] }];
  const check = (orgId: string, appId: string) =>
    pressOn.derive(readsOfState(store.state()), { orgId, appId, act: "app_deletion" }).kind ===
    "offered";
  seedHqNavigation(store, "org", { structure: { apps, ungrouped: [] } });
  expect(check("org", "shop")).toBe(true);
  expect(check("org", "other")).toBe(false);
  expect(check("other", "shop")).toBe(false);
  seedHqNavigation(store, "org", { structure: { apps, ungrouped: [] }, live: false });
  expect(check("org", "shop")).toBe(false);
  store.close();
  registry.dispose();
  for (const may of [
    undefined,
    [],
    [{ act: "app_rename" }],
    [grant, grant],
    [{ ...grant, not: "unread" }],
  ])
    expect(projectPress({ may }, "app_deletion").kind).not.toBe("offered");
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | subject?.may?.filter((answer) => answer.act === act) → subject?.may?.filter((answer) => answer.act !== act)
it("PJ-WEB-HOLD: A Stage takes its own answer even beside an application rename", () => {
  const stage = {
    may: [{ act: "deploy_key", not: "busy", line: "Wait." }, { act: "stage_removal" }],
    operation: operation("app_rename"),
  };
  expect(projectPress(stage, "stage_removal")).toEqual({ kind: "offered" });
  expect(
    projectPress(
      { ...stage, may: [{ act: "stage_removal", not: "future", line: "Wait here." }] },
      "stage_removal",
    ),
  ).toEqual({ kind: "absent", why: "Wait here." });
});
