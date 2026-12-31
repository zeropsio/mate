import { MessagesTimeline } from "~/components/chat/MessagesTimeline";
import {
  checkNotices,
  commentedNotice,
  compactingAfterAnswer,
  continuedAfterLimit,
  droppedRepair,
  failedSetup,
  mergedChecksNotices,
  mergedRepair,
  noticeChanges,
  noticeWithChange,
  reposNotice,
  serviceNotice,
  startedAfterSignIn,
  steeredIntoCompaction,
  wokenByNotice,
  wokenByTask,
} from "./mate-notice.fixtures";
import states from "./mate-notice.states";
import { defineFlow, withRunCards } from "./mount";

const serviceReplies = {
  working: "The worker's repository has no setup for it; adding one now.",
  ended:
    "The worker runs now: its zerops.yaml had no setup named worker, so I added one and deployed it.",
};

export default defineFlow(states, {
  // The runs its entries tell, as the engine hands a Mate's conversation them.
  view: withRunCards(MessagesTimeline, (props) => props),
  frame: "page",
  states: {
    "N-mate": noticeWithChange(noticeChanges.conflict),
    "N-mate-repos": noticeWithChange(noticeChanges.conflict, undefined, reposNotice),
    "N-checks": noticeWithChange(noticeChanges.checksFailed, undefined, checkNotices.github),
    "N-checks-many": noticeWithChange(noticeChanges.checksFailed, undefined, checkNotices.many),
    "N-checks-unread": noticeWithChange(noticeChanges.checksFailed, undefined, checkNotices.unread),
    "N-merged-checks": noticeWithChange(
      noticeChanges.merged,
      undefined,
      mergedChecksNotices.failed,
    ),
    "N-merged-checks-unread": noticeWithChange(
      noticeChanges.merged,
      undefined,
      mergedChecksNotices.unread,
    ),
    "N-repair-dropped": droppedRepair,
    "N-repair-merged": mergedRepair,
    "N-commented": commentedNotice,
    "N-setup-working": failedSetup(true),
    "N-setup-resting": failedSetup(false),
    "N-woke-working": wokenByNotice(true),
    "N-woke-ended": wokenByNotice(false),
    "N-service": noticeWithChange(noticeChanges.checksFailed, undefined, serviceNotice),
    "N-woke-service-working": wokenByNotice(true, serviceNotice, serviceReplies),
    "N-woke-service-ended": wokenByNotice(false, serviceNotice, serviceReplies),
    "N-woke-task-working": wokenByTask(true),
    "N-woke-task-ended": wokenByTask(false),
    "N-limit-continued": continuedAfterLimit(false),
    "N-limit-continued-on-another": continuedAfterLimit(true),
    "N-signed-in-again": startedAfterSignIn(),
    "N-steer-compact-working": steeredIntoCompaction(true),
    "N-steer-compact-ended": steeredIntoCompaction(false),
    "N-engine-compacting": compactingAfterAnswer(),
  },
});
