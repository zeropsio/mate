/**
 * The Add a Stage sheet's data for `stages.flow.tsx`: Almanac's Stage tier (an app on Bun and its
 * database), the sheet as `stageSheet` says it before the press, its steps, and the drafts a
 * person types into its form. Data only: `StageSheet` and `StageDraftForm` draw it.
 */
import type {
  AddStageProcess,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";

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
    line: "Its own address to try each change on before Production.",
    creates: [
      { hostname: "app", kind: "Bun 1.4" },
      { hostname: "db", kind: "PostgreSQL 18" },
    ],
    costs: "2 running copies · free Lightweight package",
  },
  press: { act: "add", label: "Add a Stage", held: false },
  hold: undefined,
};

export const ADD_STAGE_PROCESS: AddStageProcess = {
  process: "add-stage",
  mayPress: true,
  waitsOnReader: false,
  setup: { state: "next" },
  parts: ["app", "db"],
};

/** The form as it opens: no name yet, main, every push. */
export const NEW_DRAFT: StageDraft = { name: "", source: "main", branch: "", rule: "every-push" };

/** A client's demo from the release branch, built only when someone presses Update. */
export const BRANCH_DRAFT: StageDraft = {
  name: "Client demo",
  source: "branch",
  branch: "release",
  rule: "manual",
};
