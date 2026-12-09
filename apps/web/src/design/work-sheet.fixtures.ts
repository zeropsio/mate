import type { ComponentProps } from "react";

import type { WorkSheetState } from "./reviewHarnessStates";
import { lark, processBlockStates } from "./process-block.fixtures";
import type states from "./work-sheet.states";

export type WorkSheetStateProps = ComponentProps<typeof WorkSheetState>;

export const workSheetFixtures = {
  "p4-draft-ready": { step: "p4-draft-ready" },
  "p4-draft-ready-no-drop": { step: "p4-draft-ready-no-drop" },
  "p4-draft-at-work": { step: "p4-draft-at-work" },
  "task-change-with-brief": { step: "task-change-with-brief" },
  "p6-backlog-task": { step: "p6-backlog-task" },
  "p9-backlog-task-sketch": { step: "p9-backlog-task-sketch" },
  "p36-taken-on-the-board": { step: "p36-taken-on-the-board" },
  "p37-taken-with-crew": {
    step: "p37-taken-with-crew",
    // The same steps its card in the chat draws while a piece asks.
    work: {
      ...processBlockStates["p36-asks"],
      mate: lark,
      app: "Plant shop",
    },
  },
  "taken-with-draft": { step: "taken-with-draft" },
  "merged-with-pull-request": { step: "merged-with-pull-request" },
  "live-with-pull-request": { step: "live-with-pull-request" },
  "ended-without-change": { step: "ended-without-change" },
  "p41-piece-review": { step: "p41-piece-review" },
  "p56-crew-draft-ready": { step: "p56-crew-draft-ready" },
  "p57-crew-draft-wide": { step: "p57-crew-draft-wide" },
  "p77-two-drafts-ready": { step: "p77-two-drafts-ready" },
  "change-with-pull-request": { step: "change-with-pull-request" },
  "merged-on-the-board": { step: "merged-on-the-board" },
  "board-lanes": { step: "board-lanes" },
  "board-ready-picked": { step: "board-ready-picked" },
  "board-draftless-picked": { step: "board-draftless-picked" },
  "taken-replied": { step: "taken-replied" },
  "board-replied-picked": { step: "board-replied-picked" },
} satisfies Record<(typeof states.states)[number]["id"], WorkSheetStateProps>;
