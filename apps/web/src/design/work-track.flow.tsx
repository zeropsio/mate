import { WorkTrackBar } from "~/components/zerops/workTrack/WorkTrack";

import { defineFlow } from "./mount";
import { WORK_TRACKS, WREN_REVIEW } from "./work-track.fixtures";
import states from "./work-track.states";

export default defineFlow(states, {
  view: WorkTrackBar,
  frame: "page",
  states: {
    "beads-none": { look: "beads", track: WORK_TRACKS.none },
    "beads-draft": { look: "beads", track: WORK_TRACKS.draft, review: WREN_REVIEW },
    "beads-preview": { look: "beads", track: WORK_TRACKS.preview, review: WREN_REVIEW },
    "beads-stage": { look: "beads", track: WORK_TRACKS.stage },
    "beads-live": { look: "beads", track: WORK_TRACKS.live },
    "beads-no-stage": { look: "beads", track: WORK_TRACKS.noStage },
    "pill-none": { look: "pill", track: WORK_TRACKS.none, open: true },
    "pill-draft": { look: "pill", track: WORK_TRACKS.draft, review: WREN_REVIEW, open: true },
    "pill-preview": { look: "pill", track: WORK_TRACKS.preview, review: WREN_REVIEW, open: true },
    "pill-stage": { look: "pill", track: WORK_TRACKS.stage, open: true },
    "pill-live": { look: "pill", track: WORK_TRACKS.live, open: true },
    "pill-no-stage": { look: "pill", track: WORK_TRACKS.noStage, open: true },
  },
});
