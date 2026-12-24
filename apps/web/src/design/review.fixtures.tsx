/**
 * The change sheet in each state it reaches (`changeSheetKit`), drawn by the sheet the app runs:
 * the flow `review` stands it as the work sheet stands over the page; a work sheet's state holds
 * it in its own frame.
 */
import {
  CHANGE_SHEET_KIT,
  changeSheetKit,
  type ChangeSheetKit,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";

import { WORK_SHEET_CARD } from "~/components/zerops/review/WorkSheet";
import {
  ChangeReviewView,
  type ChangeReviewViewProps,
} from "~/components/zerops/review/ZeropsChangeReview";
import type { ReviewDiffState } from "~/components/zerops/review/ZeropsReviewSurface";

import { organizationEvidence } from "./add-mate.fixtures";
import type { EvidenceFixture } from "./mount";
import type states from "./review.states";
import { NOW } from "./time.fixtures";

/** Its presses can be sent: the record is read and HQ answers. */
const READY = { kind: "ready" } as const;

const noop = () => {};
const NO_DIFF: ReviewDiffState = { kind: "read", file: undefined, cut: false };

export type KitChangeSheetProps = ChangeSheetKit &
  Pick<ChangeReviewViewProps, "builtMs" | "queue"> & {
    /** Each file's diff as unfolding it reads it, where the sheet draws its own work. */
    readonly diffs?: ReadonlyMap<string, ReviewDiffState> | undefined;
    /** Its Merge runs and can still be taken back, as proposed. */
    readonly undoes?: boolean | undefined;
    /** The Close of what holds it; none, no Close. */
    readonly onClose?: (() => void) | undefined;
  };

/** One kit state drawn by the sheet the app runs. */
export function KitChangeSheet({
  detail,
  sources,
  viewerId,
  previewVersions,
  comments,
  commits,
  confirmsDrop,
  moved,
  watching,
  openFold,
  asksMate,
  diffs,
  undoes,
  onClose,
  builtMs,
  queue,
}: KitChangeSheetProps) {
  return (
    <ChangeReviewView
      builtMs={builtMs}
      comments={{ state: { kind: "read", comments }, retry: noop }}
      commits={{ kind: "read", value: commits }}
      confirmsDrop={confirmsDrop}
      detail={detail}
      diffs={diffs === undefined ? undefined : { diffOf: (path) => diffs.get(path) ?? NO_DIFF }}
      now={NOW}
      onAskMate={asksMate ? () => undefined : undefined}
      onClose={onClose}
      onPress={noop}
      onReadAgain={noop}
      onSelect={noop}
      onViewBase={noop}
      openFold={openFold}
      operation={{ stateOf: () => READY, moved, mayUndo: undoes, outcome: undefined }}
      previewVersions={previewVersions}
      queue={queue}
      sources={sources}
      viewerId={viewerId}
      watching={watching}
    />
  );
}

/** One state as the work's sheet stands: 640 wide over the page, nothing behind it dimmed. */
export function KitChangeSheetStage(props: ChangeSheetKit & Pick<KitChangeSheetProps, "undoes">) {
  return (
    <div className="flex justify-end bg-background p-3">
      <div className={`w-160 ${WORK_SHEET_CARD}`}>
        <KitChangeSheet {...props} onClose={noop} />
      </div>
    </div>
  );
}

/** An address opens beside the conversation through the viewer's session: a state with one hands it in. */
const SIGNED_IN = { viewer: organizationEvidence.viewer };

export const reviewFixtures = Object.fromEntries(
  CHANGE_SHEET_KIT.flatMap((state) => {
    const props = changeSheetKit(state);
    const drawn = [
      state.id,
      state.links === undefined ? props : { kind: "evidence" as const, evidence: SIGNED_IN, props },
    ];
    return state.id === "B-merging"
      ? [drawn, ["B-merging-undo", { ...props, undoes: true }]]
      : [drawn];
  }),
) as Readonly<
  Record<(typeof states.states)[number]["id"], ChangeSheetKit | EvidenceFixture<ChangeSheetKit>>
>;
