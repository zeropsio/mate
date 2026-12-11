import { ChangePageFrame } from "~/components/zerops/ZeropsGroupDetail";
import { WORK_SHEET_CARD } from "~/components/zerops/review/WorkSheet";
import { defineFlow } from "./mount";
import { changeReviewFixtures, type ChangeReviewStageProps } from "./change-review.fixtures";
import states from "./change-review.states";

/** One state as the app stands it: the change's page, or its sheet 640 wide over the page. */
function ChangeReviewStage({ page, sheet }: ChangeReviewStageProps) {
  return page ? (
    <div className="h-dvh overflow-hidden" data-review-page="">
      <ChangePageFrame>{sheet}</ChangePageFrame>
    </div>
  ) : (
    <div className="flex justify-end bg-background p-3">
      <div className={`w-160 ${WORK_SHEET_CARD}`}>{sheet}</div>
    </div>
  );
}

export default defineFlow(states, {
  view: ChangeReviewStage,
  frame: "page",
  states: changeReviewFixtures,
});
