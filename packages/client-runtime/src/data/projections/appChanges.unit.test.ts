import { expect, it } from "vite-plus/test";

import type { HqOperation } from "../../zerops/hq/client.ts";
import {
  environmentNameOf,
  placeBeingRemoved,
  appChangesOf,
  changeHeldBy,
  removalHoldOf,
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

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |   if (input.subject === "Stage" && input.deploying === true) →   if (false)
it("PJ-CHANGE-HELD-DEPLOY: A Stage's removal is held while a deploy to it runs, as HQ refuses it stage_rollout_running, said before anything is typed; breaks: Remove Stage 4 arms red after its first deploy started and answers the refusal only after the press (prod 12-20)", () => {
  expect({
    deploying: removalHoldOf({
      appWide: undefined,
      creation: undefined,
      deploying: true,
      title: "Stage 4",
      subject: "Stage",
    }),
    idle: removalHoldOf({
      appWide: undefined,
      creation: undefined,
      deploying: false,
      title: "Stage 4",
      subject: "Stage",
    }),
  }).toEqual({
    deploying: "A deploy to this Stage is under way. Remove it once that ends.",
    idle: undefined,
  });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |   if (operationOpen(input.creation)) →   if (operationOpen(input.creation) || true)
it("PJ-CHANGE-HELD: A place's removal is held only by the project's rename or deletion, or by that place's own creation still running; another place's removal or creation goes on beside it; breaks: Remove Stage 3 says Removing Stage 2 is under way while HQ would take both (Karel #1372: mazání nech klidně vedle sebe)", () => {
  const hold = (appWide: HqOperation | undefined, creation: HqOperation | undefined) =>
    removalHoldOf({ appWide, creation, title: "Stage 3", subject: "Stage" });
  expect({
    besideOthers: hold(undefined, undefined),
    rename: hold(operation("app_rename"), undefined),
    deletion: removalHoldOf({
      appWide: operation("app_deletion"),
      creation: undefined,
      title: "Production",
      subject: "Production",
    }),
    ownCreation: hold(undefined, operation("environment", { tier: "stage" })),
  }).toEqual({
    besideOthers: undefined,
    rename: "Renaming the project is under way on this project. Remove this Stage once it ends.",
    deletion: "Deleting the project is under way on this project. Remove Production once it ends.",
    ownCreation: "Stage 3 is still being created. Remove this Stage once it is up.",
  });
});

// witness: packages/client-runtime/src/data/projections/placeOperations.ts |   return kind === "going" || kind === "waiting"; →   return kind === "going";
it("PJ-CHANGE-OPEN: A change holds while it runs or waits for its maker's Continue, and not once it ended; breaks: a removal's press opens into HQ's operation_in_flight refusal while a rename waits for its maker", () => {
  const lapsed = { step: "grants", code: "token_expired", at: AT, origin: "zerops" } as never;
  const held = (appWide: HqOperation | undefined) =>
    removalHoldOf({ appWide, creation: undefined, title: "Stage", subject: "Stage" }) !== undefined;
  expect({
    going: held(operation("app_rename")),
    waiting: held(operation("app_rename", { failure: lapsed, continueBy: "u-1" })),
    ended: held(operation("app_rename", { failure: lapsed })),
    none: held(undefined),
  }).toEqual({ going: true, waiting: true, ended: false, none: false });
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

const stageCreation = (name: string) => ({
  name,
  tier: "stage" as const,
  operation: operation("environment", { tier: "stage" }),
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |       return change.kind !== "app_deletion"; →       return true;
it("PJ-CHANGE-HELD-APP: The project's Delete and Rename name the change that runs on one of its places before anything is typed, a Stage's creation HQ carries in places included, and a deletion already running is its own page's run, never a hold; breaks: Delete the project says This project is already being deleted while a Stage is being created (Karel 12-20 17:02)", () => {
  const creating = {
    appName: "Sachy",
    changes: appChangesOf({
      environments: [],
      places: [stageCreation("stage-2")],
      appOperation: undefined,
    }),
  };
  const deleting = {
    appName: "Sachy",
    changes: appChangesOf({
      environments: [],
      places: [],
      appOperation: operation("app_deletion"),
    }),
  };
  expect({
    deletion: changeHeldBy(creating, "delete-project"),
    rename: changeHeldBy(creating, "rename-project"),
    ownDeletion: changeHeldBy(deleting, "delete-project"),
    untold: changeHeldBy({ ...creating, appName: undefined }, "delete-project"),
  }).toEqual({
    deletion: "Adding Stage 2 is under way on Sachy. Delete the project once it ends.",
    rename: "Adding Stage 2 is under way on Sachy. Rename the project once it ends.",
    ownDeletion: undefined,
    untold: "Adding Stage 2 is under way on this project. Delete the project once it ends.",
  });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |       return change.kind === "app_rename" || change.kind === "app_deletion"; →       return true;
it("PJ-CHANGE-HELD-MATE: A Mate's Rename is held by the project's rename or deletion only, and goes on beside a Stage's creation or removal, which targets its own place (mate-hq b40); breaks: Rename the Mate is held while HQ would take it", () => {
  const read = (appOperation: HqOperation | undefined) => ({
    appName: "Sachy",
    changes: appChangesOf({ environments: [], places: [stageCreation("stage-2")], appOperation }),
  });
  expect({
    beside: changeHeldBy(read(undefined), "rename-mate"),
    deleting: changeHeldBy(read(operation("app_deletion")), "rename-mate"),
  }).toEqual({
    beside: undefined,
    deleting: "Deleting the project is under way on Sachy. Rename the Mate once it ends.",
  });
});
