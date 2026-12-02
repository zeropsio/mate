import { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import {
  commentedNotice,
  droppedRepair,
  failedSetup,
  mergedRepair,
  noticeChanges,
  noticeWithChange,
} from "./mate-notice.fixtures";
import states from "./mate-notice.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: MessagesTimeline,
  frame: "page",
  states: {
    "N-mate": noticeWithChange(noticeChanges.conflict),
    "N-settled": noticeWithChange(noticeChanges.merged),
    "N-dropped": noticeWithChange(noticeChanges.dropped),
    "N-repair-dropped": droppedRepair,
    "N-repair-merged": mergedRepair,
    "N-commented": commentedNotice,
    "N-setup-working": failedSetup(true),
    "N-setup-resting": failedSetup(false),
  },
});
