import { HeaderReviewDoor } from "~/components/zerops/SidebarProjectReview";

import { defineFlow } from "./mount";
import { WORK_TRACK_STATES } from "./work-track.fixtures";
import states from "./work-track.states";

/** The Mate's pill in its conversation's top bar, its track open as a press opens it. */
const open = <State extends object>(state: State) => ({
  ...state,
  groupId: "plant-shop",
  defaultOpen: true,
});

export default defineFlow(states, {
  view: HeaderReviewDoor,
  frame: "page",
  states: {
    nothing: open(WORK_TRACK_STATES.nothing),
    draft: open(WORK_TRACK_STATES.draft),
    preview: open(WORK_TRACK_STATES.preview),
    "first-preview": open(WORK_TRACK_STATES.firstPreview),
    "preview-building": open(WORK_TRACK_STATES.previewBuilding),
    "preview-checking": open(WORK_TRACK_STATES.previewChecking),
    "preview-building-reader": open(WORK_TRACK_STATES.previewBuildingReader),
    "preview-waiting": open(WORK_TRACK_STATES.previewWaiting),
    "preview-rebuilding": open(WORK_TRACK_STATES.previewRebuilding),
    "preview-failed": open(WORK_TRACK_STATES.previewFailed),
    "preview-failed-review": open(WORK_TRACK_STATES.previewFailedReview),
    "preview-failed-release": open(WORK_TRACK_STATES.previewFailedRelease),
    "stage-deploying": open(WORK_TRACK_STATES.stageDeploying),
    "stage-waiting": open(WORK_TRACK_STATES.stageWaiting),
    "stage-failed": open(WORK_TRACK_STATES.stageFailed),
    "quiet-with-history": open(WORK_TRACK_STATES.quietWithHistory),
    five: open(WORK_TRACK_STATES.five),
    "three-drafts": open(WORK_TRACK_STATES.threeDrafts),
    many: open(WORK_TRACK_STATES.many),
    release: open(WORK_TRACK_STATES.release),
    live: open(WORK_TRACK_STATES.live),
    "no-stage": open(WORK_TRACK_STATES.noStage),
    unread: open(WORK_TRACK_STATES.unread),
  },
});
