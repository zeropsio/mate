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
    "preview-failed": open(WORK_TRACK_STATES.previewFailed),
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
