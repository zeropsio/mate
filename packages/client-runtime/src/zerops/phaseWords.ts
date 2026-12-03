import type { WorkState } from "./work/workState.ts";

export const CHECKING_WORD = "Checking";

export const PHASE_WORDS = {
  draft: "Working on",
  preview: "Checked",
  stage: "Merged",
  production: "Live",
} as const;

export const WORK_STATE_WORDS = {
  notStarted: "Not started",
  making: PHASE_WORDS.draft,
  checked: PHASE_WORDS.preview,
  merged: PHASE_WORDS.stage,
  live: PHASE_WORDS.production,
  ended: "Ended",
} as const satisfies Record<WorkState, string>;
