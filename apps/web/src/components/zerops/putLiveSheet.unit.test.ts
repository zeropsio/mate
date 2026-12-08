import { expect, it } from "vite-plus/test";

import { stageSheet, stageSheetNow } from "../../zerops/addStage.logic.ts";
import { putLiveOf, putLiveSheet, putLiveSheetNow } from "../../zerops/putLive.logic.ts";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { endOperationIntent } from "./ZeropsOperationEnd.logic.ts";

const sheet = (stageHeld: boolean | undefined) =>
  putLiveSheet({
    project: "Shop",
    changes: [{ title: "Tea finder" }],
    recipe: "present",
    creates: [],
    shapes: [],
    stageHeld,
  });

// witness: apps/web/src/zerops/putLive.logic.ts | : { unplacedProjectId: standing.unplacedProjectId }), → : {}),
it("MN130: A failed Put it live keeps the project HQ says it could not place, and names none when HQ omits it; breaks: its production row cannot identify the project involved.", () => {
  const operation: HqOperation = {
    id: "op-1",
    kind: "put_live",
    phase: "project_requested",
    acceptedAt: "2026-11-24T10:00:00Z",
    at: "2026-11-24T10:00:00Z",
    failure: {
      step: "place",
      code: "placed_or_production_taken",
      origin: "hq",
      at: "2026-11-24T10:00:00Z",
    },
    unplacedProjectId: "project-1",
  };
  expect(putLiveOf(operation)).toMatchObject({ kind: "failed", unplacedProjectId: "project-1" });
  const { unplacedProjectId: _unplaced, ...withoutProject } = operation;
  expect(putLiveOf(withoutProject)).not.toHaveProperty("unplacedProjectId");
});

// witness: apps/web/src/zerops/putLive.logic.ts | const later = input.stageHeld === false ? PUT_LIVE_LATER : undefined; → const later = input.stageHeld !== true ? PUT_LIVE_LATER : undefined;
it("MN52: Put it live suggests adding a stage only once HQ's environments are read and hold none; breaks: an application with a stage is told to add one, or the suggestion paints and is taken back", () => {
  expect(sheet(false).later).toBeDefined();
  expect(sheet(true).later).toBeUndefined();
  expect(sheet(undefined).later).toBeUndefined();
});

const standing = {
  pressedHere: false,
  going: false,
  placed: false,
  otherSetup: false,
  zeropsProduction: false,
  setUpOffered: true,
  outsideOffered: false,
  waits: undefined,
  refused: undefined,
};

// witness: apps/web/src/zerops/putLive.logic.ts | if (input.placed) → if (input.placed && input.going)
it("MN53: Once HQ holds the application's production, a sheet not pressed here leads to it and offers neither a start nor a second production, whether or not HQ's operation still runs; breaks: a second device proposes production 2 and HQ refuses it", () => {
  for (const going of [true, false]) {
    const now = putLiveSheetNow(sheet(false), { ...standing, going, placed: true });
    expect(now.placed).toBe(true);
    expect(now.setUpYourself).toBe(false);
    expect(now.hold).toBeUndefined();
  }
  const absent = putLiveSheetNow(sheet(false), { ...standing, zeropsProduction: true });
  expect(absent.placed).toBeUndefined();
  expect(absent.setUpYourself).toBe(true);
});

// witness: apps/web/src/zerops/putLive.logic.ts | const offers = { setUpYourself: input.setUpOffered, alreadyLive: input.outsideOffered }; → const offers = { setUpYourself: input.setUpOffered, alreadyLive: input.setUpOffered };
it("MN513: Put it live offers Already live elsewhere to whoever may say production is deployed outside Mate, and to nobody once production is made or its run is under way; breaks: an Owner cannot say production runs elsewhere, or a reader is offered a form HQ refuses", () => {
  const open = { ...standing, zeropsProduction: true, setUpOffered: false };
  expect(putLiveSheetNow(sheet(false), { ...open, outsideOffered: true }).alreadyLive).toBe(true);
  expect(
    putLiveSheetNow(sheet(false), { ...open, setUpOffered: true, outsideOffered: false })
      .alreadyLive,
  ).toBe(false);
  for (const under of [{ placed: true }, { going: true }, { pressedHere: true }])
    expect(
      putLiveSheetNow(sheet(false), { ...open, outsideOffered: true, ...under }).alreadyLive,
    ).toBe(false);
});

// witness: apps/web/src/zerops/putLive.logic.ts | ...(standing.endable === true ? { endable: true as const } : {}), → ...({}),
it("MN73: A Put it live waiting on a lost answer can be ended by whoever HQ offers its End, and by nobody else; breaks: the application stays held with no way out", () => {
  const waiting = (offers: ReadonlyArray<string>): HqOperation => ({
    id: "op-1",
    kind: "put_live",
    phase: "project_requested",
    acceptedAt: "2026-11-24T10:00:00Z",
    at: "2026-11-24T10:00:00Z",
    continueBy: "maker",
    failure: {
      step: "zerops",
      code: "zerops_not_answering",
      origin: "hq",
      at: "2026-11-24T10:00:00Z",
    },
    offers,
  });
  expect(endOperationIntent(putLiveOf(waiting(["continue", "end"])), "org-1", "app-1")).toEqual({
    kind: "end-operation",
    orgId: "org-1",
    id: "op-1",
    appId: "app-1",
  });
  expect(endOperationIntent(putLiveOf(waiting(["continue"])), "org-1", "app-1")).toBeUndefined();
});

// witness: apps/web/src/zerops/addStage.logic.ts | if (input.otherSetup) return → if (input.otherSetup && input.going) return
it("MN547: The Stage sheet names the services and running copies the project's Stage setup file makes, and its button waits while another setup runs on the application; breaks: a press HQ refuses with operation_in_flight is offered, or the sheet counts copies the Stage does not run", () => {
  const yaml = [
    "services:",
    "  - hostname: app",
    "    type: bun@1.4",
    "    minContainers: 2",
    "  - hostname: db",
    "    type: postgresql@18",
  ].join("\n");
  const model = stageSheet({ project: "Shop", recipe: "present", yaml });
  expect(model.stage.creates?.map(({ hostname }) => hostname)).toEqual(["app", "db"]);
  expect(model.stage.costs).toContain("3 running copies");
  const idle = {
    pressedHere: false,
    going: false,
    otherSetup: false,
    zeropsStage: true,
    waits: undefined,
    refused: undefined,
  };
  expect(stageSheetNow(model, idle).hold).toBeUndefined();
  expect(stageSheetNow(model, { ...idle, otherSetup: true }).hold).toBeDefined();
});
