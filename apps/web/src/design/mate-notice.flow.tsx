import { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import {
  changeNotice,
  changeLifecycle,
  changeStageLifecycle,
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
    "N-accepted": changeNotice("accepted"),
    "N-lifecycle": changeLifecycle,
    "N-stage": changeStageLifecycle,
    "N-asked": changeNotice("asked"),
    "N-new-version": changeNotice("newVersion"),
    "N-accepted-rule": changeNotice("acceptedByRule"),
    "N-accepted-automated": changeNotice("acceptedByAutomatedMate"),
    "N-pr-opened": changeNotice("pullOpened"),
    "N-pr-updated": changeNotice("pullUpdated"),
    "N-merged-rule": changeNotice("mergedByRule"),
    "N-merged-github": changeNotice("mergedOnGitHub"),
    "N-dropped-in-mate": changeNotice("dropped"),
    "N-closed-github": changeNotice("closedOnGitHub"),
    "N-merged-part": changeNotice("mergedPart"),
    "N-merge-ended": changeNotice("mergeEnded"),
    "N-commented": changeNotice("commented"),
    "N-setup-working": failedSetup(true),
    "N-setup-resting": failedSetup(false),
  },
});
