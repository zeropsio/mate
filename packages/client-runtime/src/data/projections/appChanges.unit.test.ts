import { expect, it } from "vite-plus/test";

import type { HqOperation } from "../../zerops/hq/client.ts";
import {
  environmentNameOf,
  placeBeingRemoved,
  appChangesOf,
  changeHeldBy,
  placeStartHeld,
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

const stageCreation = (name: string) => ({
  name,
  tier: "stage" as const,
  operation: operation("environment", { tier: "stage" }),
});

const SENT = { state: "building", endedAt: null };
const QUEUED = { state: "queued", endedAt: null };
const LIVE = { state: "live", endedAt: AT };

const env = (id: string, tier: "stage" | "production", name: string, more: object = {}) => ({
  id,
  tier,
  name,
  ...more,
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |       if (change.environmentId !== press.environmentId) return false; →       if (false) return false;
it("PJ-CHANGE-HELD: A place's removal is held only by the project's rename or deletion or by a change of that place (its creation, a deploy to the Stage), never by another place's removal or creation, as HQ admits (M5); breaks: Remove Stage? greys its press while Production is being removed (Karel 12-20 19:23, #1372: mazání nech klidně vedle sebe)", () => {
  const read = (environments: ReadonlyArray<object>, appOperation?: HqOperation) => ({
    appName: "Sachy",
    changes: appChangesOf({ environments: environments as never, places: [], appOperation }),
  });
  const stage = { act: "remove-stage", environmentId: "e-s" } as const;
  const production = { act: "remove-production", environmentId: "e-p" } as const;
  const removingProduction = env("e-p", "production", "Production", {
    operation: operation("production_removal"),
  });
  const removingStage = env("e-s", "stage", "Stage", { operation: operation("stage_removal") });
  expect({
    stageBesideProduction: changeHeldBy(
      read([removingProduction, env("e-s", "stage", "Stage")]),
      stage,
    ),
    productionBesideStage: changeHeldBy(
      read([env("e-p", "production", "Production"), removingStage]),
      production,
    ),
    ownRun: changeHeldBy(read([removingStage]), stage),
    rename: changeHeldBy(read([], operation("app_rename")), stage),
    deletion: changeHeldBy(read([], operation("app_deletion")), production),
    deploying: changeHeldBy(read([env("e-s", "stage", "Stage 4", { jobs: [SENT] })]), stage),
    otherDeploying: changeHeldBy(read([env("e-x", "stage", "Stage 4", { jobs: [SENT] })]), stage),
  }).toEqual({
    stageBesideProduction: undefined,
    productionBesideStage: undefined,
    ownRun: undefined,
    rename: "Renaming the project is under way on Sachy. Remove this Stage once it ends.",
    deletion: "Deleting the project is under way on Sachy. Remove Production once it ends.",
    deploying: "Deploying to Stage 4 is under way on Sachy. Remove this Stage once it ends.",
    otherDeploying: undefined,
  });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |     const sent = open.some((job) => job.state !== "queued"); →     const sent = open.length > 0;
it("PJ-CHANGE-HELD-DEPLOY: A deploy HQ sent to a Stage or Production holds Delete project and that place's removal; one still queued holds only the Stage's removal, as HQ admits them; breaks: Delete project and Remove Production are pressed into project_write_in_flight for as long as a deploy runs, or are held for one HQ would drop", () => {
  const held = (tier: "stage" | "production", jobs: ReadonlyArray<object>) => {
    const name = tier === "stage" ? "Stage" : "Production";
    const read = {
      appName: "Sachy",
      changes: appChangesOf({
        environments: [env("e", tier, name, { jobs }) as never],
        places: [],
        appOperation: undefined,
      }),
    };
    const act = tier === "stage" ? "remove-stage" : "remove-production";
    return {
      deletion: changeHeldBy(read, { act: "delete-project" }),
      removal: changeHeldBy(read, { act, environmentId: "e" }),
      rename: changeHeldBy(read, { act: "rename-project" }),
    };
  };
  const free = { deletion: undefined, removal: undefined, rename: undefined };
  expect({
    production: held("production", [LIVE, QUEUED, SENT]),
    stage: held("stage", [SENT]),
    productionQueued: held("production", [QUEUED, LIVE]),
    stageQueued: held("stage", [QUEUED]),
    ended: held("production", [LIVE]),
  }).toEqual({
    production: {
      deletion: "Deploying to Production is under way on Sachy. Delete the project once it ends.",
      removal: "Deploying to Production is under way on Sachy. Remove Production once it ends.",
      rename: undefined,
    },
    stage: {
      deletion: "Deploying to Stage is under way on Sachy. Delete the project once it ends.",
      removal: "Deploying to Stage is under way on Sachy. Remove this Stage once it ends.",
      rename: undefined,
    },
    productionQueued: free,
    stageQueued: {
      ...free,
      removal: "Deploying to Stage is under way on Sachy. Remove this Stage once it ends.",
    },
    ended: free,
  });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |         ...(placed === undefined ? {} : { environmentId: placed.id }), →         ...{},
it("PJ-CHANGE-HELD-CREATION: A place still being created holds its own removal, joined by HQ's name of it, and only its own; breaks: Remove Stage 3 opens into operation_in_flight while HQ still creates it, or Stage 2's removal is held by Stage 3's creation", () => {
  const read = {
    appName: undefined,
    changes: appChangesOf({
      environments: [
        env("e-3", "stage", "Stage 3", { hqName: "stage-3" }),
        env("e-2", "stage", "Stage 2", { hqName: "stage-2" }),
      ],
      places: [stageCreation("stage-3")],
      appOperation: undefined,
    }),
  };
  expect({
    own: changeHeldBy(read, { act: "remove-stage", environmentId: "e-3" }),
    other: changeHeldBy(read, { act: "remove-stage", environmentId: "e-2" }),
  }).toEqual({
    own: "Adding Stage 3 is under way on this project. Remove this Stage once it ends.",
    other: undefined,
  });
});

// witness: packages/client-runtime/src/data/projections/placeOperations.ts |   return kind === "going" || kind === "waiting"; →   return kind === "going";
it("PJ-CHANGE-OPEN: A change holds while it runs or waits for its maker's Continue, and not once it ended; breaks: a removal's press opens into HQ's operation_in_flight refusal while a rename waits for its maker", () => {
  const lapsed = { step: "grants", code: "token_expired", at: AT, origin: "zerops" } as never;
  const held = (appOperation: HqOperation | undefined) =>
    changeHeldBy(
      { appName: undefined, changes: appChangesOf({ environments: [], places: [], appOperation }) },
      { act: "remove-stage", environmentId: "e-s" },
    ) !== undefined;
  expect({
    going: held(operation("app_rename")),
    waiting: held(operation("app_rename", { failure: lapsed, continueBy: "u-1" })),
    ended: held(operation("app_rename", { failure: lapsed })),
    none: held(undefined),
  }).toEqual({ going: true, waiting: true, ended: false, none: false });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |         change.tier === "production" || →         false ||
it("PJ-CHANGE-HELD-START: Adding a place is held by the project's rename or deletion, a Production's by another Production being created, and a Stage goes beside other Stages being created, as HQ admits it; breaks: Add a Stage greys while another Stage is created, or a second Put live goes out into placed_or_production_taken", () => {
  const facts = (
    places: ReadonlyArray<ReturnType<typeof stageCreation>>,
    appOperation?: HqOperation,
  ) => ({
    appName: "Sachy",
    places,
    appOperation,
  });
  const production = {
    name: "production",
    tier: "production" as const,
    operation: operation("put_live"),
  };
  expect({
    stageBeside: placeStartHeld(facts([stageCreation("stage-2")]), { act: "add-stage" }),
    stageRenaming: placeStartHeld(facts([], operation("app_rename")), { act: "add-stage" }),
    secondProduction: placeStartHeld(facts([production as never]), { act: "put-live" }),
    productionBesideStage: placeStartHeld(facts([stageCreation("stage-2")]), { act: "put-live" }),
  }).toEqual({
    stageBeside: undefined,
    stageRenaming: "Renaming the project is under way on Sachy. Add a Stage once it ends.",
    secondProduction: "Putting Production live is under way on Sachy. Put live once it ends.",
    productionBesideStage: undefined,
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

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |       return change.queued !== true && change.kind !== "app_deletion"; →       return true;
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
    deletion: changeHeldBy(creating, { act: "delete-project" }),
    rename: changeHeldBy(creating, { act: "rename-project" }),
    ownDeletion: changeHeldBy(deleting, { act: "delete-project" }),
    untold: changeHeldBy({ ...creating, appName: undefined }, { act: "delete-project" }),
  }).toEqual({
    deletion: "Adding Stage 2 is under way on Sachy. Delete the project once it ends.",
    rename: "Adding Stage 2 is under way on Sachy. Rename the project once it ends.",
    ownDeletion: undefined,
    untold: "Adding Stage 2 is under way on this project. Delete the project once it ends.",
  });
});

// witness: packages/client-runtime/src/data/projections/project/stagesBeingRemoved.ts |     case "rename-mate": →     case "rename-mate": return true;
it("PJ-CHANGE-HELD-MATE: A Mate's Rename is held by the project's rename or deletion only, and goes on beside a Stage's creation or removal, which targets its own place (mate-hq b40); breaks: Rename the Mate is held while HQ would take it", () => {
  const read = (appOperation: HqOperation | undefined) => ({
    appName: "Sachy",
    changes: appChangesOf({ environments: [], places: [stageCreation("stage-2")], appOperation }),
  });
  expect({
    beside: changeHeldBy(read(undefined), { act: "rename-mate" }),
    deleting: changeHeldBy(read(operation("app_deletion")), { act: "rename-mate" }),
  }).toEqual({
    beside: undefined,
    deleting: "Deleting the project is under way on Sachy. Rename the Mate once it ends.",
  });
});
