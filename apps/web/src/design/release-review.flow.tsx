import { ReleaseLookContext } from "~/components/zerops/review/ReleaseCard";
import { WORK_SHEET_CARD } from "~/components/zerops/review/WorkSheet";
import { defineFlow } from "./mount";
import type { ChangeReviewStageProps } from "./change-review.fixtures";
import { releaseReviewFixtures } from "./release-review.fixtures";
import states from "./release-review.states";

/** Drawn as the card in every opening; the head's line is the app bar harness's (`ReleaseCardFor`). */
const CARD_LOOK = { kind: "card", onAll: () => undefined } as const;

/** One state as the app stands it: the release's card, 416 wide at the page's right edge. */
function ReleaseReviewStage({ sheet }: ChangeReviewStageProps) {
  return (
    <div className="flex justify-end bg-background p-3">
      <div className={`w-104 ${WORK_SHEET_CARD}`}>
        <ReleaseLookContext value={CARD_LOOK}>{sheet}</ReleaseLookContext>
      </div>
    </div>
  );
}

export default defineFlow(states, {
  view: ReleaseReviewStage,
  frame: "page",
  states: releaseReviewFixtures,
});
