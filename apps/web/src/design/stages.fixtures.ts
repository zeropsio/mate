/**
 * The Add a Stage sheet's data for `stages.flow.tsx`: Almanac's Stage tier (an app on Bun and its
 * database), the sheet as `stageSheet` says it before the press, its steps, and the drafts a
 * person types into its form. Data only: `StageSheet` and `StageDraftForm` draw it.
 */
import type {
  AddStageProcess,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";

import type { AddPlaceFactWords } from "~/zerops/addPlace.logic";
import type { StageSheetModel } from "~/zerops/addStage.logic";
import type { StageDraft } from "~/zerops/stage.logic";

import { NOW } from "./time.fixtures";

export const STAGE_READER: ProcessReader = {
  person: { id: "cleo", name: "Cleo" },
  now: NOW,
  clock: (iso) => iso.slice(11, 16),
};

export const ADD_STAGE_MODEL: StageSheetModel = {
  title: "Add a Stage to Almanac",
  stage: {
    creates: [
      { hostname: "app", kind: "Bun 1.4" },
      { hostname: "db", kind: "PostgreSQL 18" },
    ],
    costs: "2 running copies · free Lightweight package",
  },
  press: { act: "add", label: "Add a Stage", held: false },
  hold: undefined,
};

/** Where only a Git branch can be a Stage: the press held, the sheet leading to the Git form. */
export const GIT_ONLY_MODEL: StageSheetModel = {
  ...ADD_STAGE_MODEL,
  press: { act: "add", label: "Add a Stage", held: true },
  hold: "A Stage can be added here only as a Git branch.",
  gitOnly: true,
};

export const ADD_STAGE_PROCESS: AddStageProcess = {
  process: "add-stage",
  mayPress: true,
  waitsOnReader: false,
  setup: { state: "next" },
  parts: ["app", "db"],
};

/** The form as it opens: no name yet, main, every push. */
export const NEW_DRAFT: StageDraft = {
  name: "Stage",
  source: "main",
  branch: "",
  rule: "every-push",
  ownMate: false,
};

/** A further Stage of a project that holds QA and Demo: its name filled, its details open. */
export const NEXT_DRAFT: StageDraft = { ...NEW_DRAFT, name: "Stage 3" };

/** A client's demo from the release branch, built only when someone presses Update. */
export const BRANCH_DRAFT: StageDraft = {
  name: "Client demo",
  source: "branch",
  branch: "release",
  rule: "manual",
  ownMate: false,
};

/** A client's demo from the release branch, born with its own Mate that someone builds in. */
export const OWN_MATE_DRAFT: StageDraft = { ...BRANCH_DRAFT, ownMate: true };

/** The Add a Stage dialog's facts (`stageFacts`) for a draft from main on every push. */
export const NEW_FACTS: ReadonlyArray<AddPlaceFactWords> = [
  { label: "Shows", value: "main, updated on every push" },
  { label: "Who opens it", value: "Everyone on Almanac, at their level there" },
  { label: "Creates", value: "Zerops project almanac-stage with app, db" },
  { label: "Costs", value: "2 running copies · free Lightweight package" },
];

/** The facts while the typed name is taken: Creates names no project (`stageFacts`). */
export const NAME_TAKEN_FACTS: ReadonlyArray<AddPlaceFactWords> = NEW_FACTS.map((fact) =>
  fact.label === "Creates" ? { ...fact, value: "Waits for a free name" } : fact,
);

/** The facts for the release branch, built only when someone presses Update. */
export const BRANCH_FACTS: ReadonlyArray<AddPlaceFactWords> = [
  { label: "Shows", value: "the release branch, updated only when you press Update" },
  ...NEW_FACTS.slice(1),
];

/** The facts for the release branch born with its own Mate. */
export const OWN_MATE_FACTS: ReadonlyArray<AddPlaceFactWords> = [
  ...BRANCH_FACTS.slice(0, 2),
  { label: "Its Mate", value: "Someone builds directly in it" },
  ...NEW_FACTS.slice(2),
];
