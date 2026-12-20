import { expect, it } from "vite-plus/test";

import type { HqOperation } from "../../zerops/hq/client.ts";
import {
  appChangesOf,
  environmentNameOf,
  placeBeingRemoved,
  removalHeldBy,
} from "./project/stagesBeingRemoved.ts";

const AT = "2026-12-20T13:00:00Z";
const operation = (kind: string, more: Partial<HqOperation> = {}): HqOperation => ({
  id: `op-${kind}`,
  kind,
  phase: "running",
  at: AT,
  acceptedAt: AT,
  ...more,
});
const stage2 = {
  id: "env-s2",
  tier: "stage",
  name: "Stage 2",
  operation: operation("stage_removal"),
};
const production = { id: "env-p", tier: "production", name: "txt - production" };

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |   const other = changes.find(({ environmentId }) => environmentId !== own.environmentId); →   const other = changes[0];
it("PJ-CHANGE-HELD: A place's removal dialog names the other change HQ holds the application for, before anything is typed, and none for its own removal; breaks: Remove Production says nothing until pressed, or says it is itself being removed while a Stage is (Karel 12-20 14:10)", () => {
  const changes = appChangesOf({ environments: [stage2, production], appOperation: undefined });
  expect({
    production: removalHeldBy(changes, { environmentId: "env-p", subject: "Production" }),
    own: removalHeldBy(changes, { environmentId: "env-s2", subject: "Stage" }),
  }).toEqual({
    production: "Removing Stage 2 is under way on this project. Remove Production once it ends.",
    own: undefined,
  });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |   return kind === "going" || kind === "waiting"; →   return kind === "going";
it("PJ-CHANGE-WORDS: An application's open changes are named by what runs, a stopped one waiting for its maker included, and an ended one is none; breaks: a dialog's press opens into HQ's operation_in_flight refusal", () => {
  const lapsed = { step: "grants", code: "token_expired", at: AT, origin: "zerops" } as never;
  const words = (appOperation: HqOperation | undefined) =>
    appChangesOf({ environments: [], appOperation }).map((change) => change.words);
  expect({
    putLive: words(operation("put_live")),
    stage: words(operation("environment", { tier: "stage" })),
    production: words(operation("environment", { tier: "production" })),
    waiting: words(operation("environment", { tier: "stage", failure: lapsed, continueBy: "u-1" })),
    ended: words(operation("environment", { tier: "stage", failure: lapsed })),
    none: words(undefined),
  }).toEqual({
    putLive: ["Putting Production live"],
    stage: ["Adding a Stage"],
    production: ["Adding Production"],
    waiting: ["Adding a Stage"],
    ended: [],
    none: [],
  });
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
