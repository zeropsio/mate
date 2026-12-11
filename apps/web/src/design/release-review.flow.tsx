import { WORK_SHEET_CARD } from "~/components/zerops/review/WorkSheet";
import { defineFlow } from "./mount";
import type { ChangeReviewStageProps } from "./change-review.fixtures";
import { releaseReviewFixtures } from "./release-review.fixtures";
import states from "./release-review.states";

/** One state as the app stands it: the release's sheet 640 wide over the page. */
function ReleaseReviewStage({ sheet }: ChangeReviewStageProps) {
  return (
    <div className="flex justify-end bg-background p-3">
      <div className={`w-160 ${WORK_SHEET_CARD}`}>{sheet}</div>
    </div>
  );
}

export default defineFlow(states, {
  view: ReleaseReviewStage,
  frame: "page",
  states: releaseReviewFixtures,
});
