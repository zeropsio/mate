import { reviewCrewTask } from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";
import type { ChangeSheetKitState } from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import type { CrewTask } from "@t3tools/contracts";
import type { ReactElement } from "react";

import { CrewTaskReviewView } from "~/components/zerops/review/ZeropsCrewTaskReview";

import { WorkSheetState, type HeldStep } from "./reviewHarnessStates";
import { NOW } from "./time.fixtures";
import {
  SHEET_LARK,
  SHEET_SOL,
  SHEET_CREW,
  SHEET_BUILT_MS,
  SHEET_CREW_BUILT_MS,
  SHEET_READY,
  SHEET_READY_NO_DROP,
  SHEET_ON_STAGE,
  FOOTER_WORK,
  FOOTER_TASK_WORK,
  WRAP_WORK,
  REVIEWS_WORK,
  SHEET_MERGED,
  kitSheet,
  type KitSheetHost,
} from "./work-sheet-kit.fixtures";
import type states from "./work-sheet.states";

const noop = () => {};
const NONE_OPEN: ReadonlyArray<string> = [];

/**
 * One step's sheet as it stands over the page: in its card, named `label` (beside, or opened
 * wide), or drawn whole by what holds it (`held`: the Board's page, a conversation's side panel).
 */
export type WorkSheetStateProps =
  | {
      readonly sheet: ReactElement;
      readonly label: string;
      readonly opensWide?: true;
      /** The change state it shows, for `data-kit-state`. */
      readonly kit?: string;
    }
  | { readonly sheet: ReactElement; readonly held: true };

function change(
  state: ChangeSheetKitState,
  host: KitSheetHost,
  opensWide?: true,
): WorkSheetStateProps {
  return {
    sheet: kitSheet(state, host),
    label: `change ${state.id}`,
    kit: `change/${state.id}`,
    ...(opensWide === undefined ? {} : { opensWide }),
  };
}

/** A step the Board's own reads draw, still made by the old harness. */
function held(step: HeldStep): WorkSheetStateProps {
  return { sheet: <WorkSheetState step={step} />, held: true };
}

const LARK_DRAFT = { face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK };
const CREW_DRAFT = {
  face: SHEET_LARK,
  crew: SHEET_CREW,
  builtMs: SHEET_CREW_BUILT_MS,
  work: WRAP_WORK,
};

export const workSheetFixtures = {
  "p4-draft-ready": change(SHEET_READY, LARK_DRAFT),
  "p4-draft-ready-no-drop": change(SHEET_READY_NO_DROP, LARK_DRAFT),
  "p4-draft-at-work": change({ ...SHEET_READY, atWork: true }, LARK_DRAFT),
  "task-change-with-brief": change(SHEET_READY, { ...LARK_DRAFT, work: FOOTER_TASK_WORK }),
  "p6-backlog-task": held("p6-backlog-task"),
  "p9-backlog-task-sketch": held("p9-backlog-task-sketch"),
  "p36-taken-on-the-board": held("p36-taken-on-the-board"),
  "p37-taken-with-crew": held("p37-taken-with-crew"),
  "taken-with-draft": held("taken-with-draft"),
  "merged-with-pull-request": held("merged-with-pull-request"),
  "live-with-pull-request": held("live-with-pull-request"),
  "ended-without-change": held("ended-without-change"),
  "p41-piece-review": {
    label: "Wrapped mark on the packing slip",
    sheet: (
      <CrewTaskReviewView
        conflicts={NONE_OPEN}
        face={{ name: "Edda", tint: "amber", face: "idle" }}
        lead={{ name: "Nell", tint: "olive", face: "idle" }}
        mateName="Lark"
        onAsk={noop}
        onClose={noop}
        onLand={noop}
        piece={{ at: 2, of: 4 }}
        press={{ kind: "idle" }}
        builtMs={11 * 60_000}
        history={[
          { words: "Planned by Nell", at: "2026-12-06T14:03:00" },
          { words: "Accepted into the plan", at: "2026-12-06T14:04:00" },
          { words: "Built by Edda", at: "2026-12-06T14:16:00" },
        ]}
        reader={{
          person: { id: "u-dana", name: "Dana" },
          now: NOW,
          // The clock time each moment of the piece's history reads at.
          clock: (iso) => iso.slice(11, 16),
        }}
        task={reviewCrewTask({
          title: "Wrapped mark on the packing slip",
          owner: "edda" as CrewTask["owner"],
          state: "review",
          brief: "Mark each wrapped plant on the packing slip, so the packer wraps the right ones.",
          doneWhen: "The packing slip prints “Gift wrap” beside every wrapped plant.",
          report: "The packing slip marks wrapped plants now.",
          diffStat: { insertions: 27, deletions: 0 },
        })}
      />
    ),
  },
  "p56-crew-draft-ready": change(SHEET_READY, CREW_DRAFT),
  "p57-crew-draft-wide": change(SHEET_READY, CREW_DRAFT, true),
  "p77-two-drafts-ready": change(SHEET_READY, {
    face: SHEET_LARK,
    builtMs: SHEET_BUILT_MS,
    queue: { words: "1/2", onNext: noop },
  }),
  // Sol's change #20, merged in Mate and on Stage, which GitHub mirrors as PR #386.
  "change-with-pull-request": change(SHEET_ON_STAGE, {
    face: SHEET_SOL,
    builtMs: SHEET_BUILT_MS,
    work: REVIEWS_WORK,
    pullRequest: SHEET_MERGED.pullRequest,
  }),
  "merged-on-the-board": held("merged-on-the-board"),
  "board-lanes": held("board-lanes"),
  "board-ready-picked": held("board-ready-picked"),
  "board-draftless-picked": held("board-draftless-picked"),
  "taken-replied": held("taken-replied"),
  "board-replied-picked": held("board-replied-picked"),
} satisfies Record<(typeof states.states)[number]["id"], WorkSheetStateProps>;
