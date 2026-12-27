/**
 * What each piece is at and who has to act on it (`CrewTask.standing`): one word, made here from the
 * crew's whole state and the rows its *Needs you* holds, so no reader works it out from a state
 * again. The person's words (`asks`, `broke`, `review`) come of their row: a piece that asks
 * nothing of the person never says it does.
 *
 * Pure.
 *
 * @module crew/engine/pieceStands
 */
import type { CrewAttention, CrewPieceStands } from "@t3tools/contracts";

import { stopWithLead } from "./decide.run.ts";
import {
  isWorking,
  leadReviews,
  reviewUnderWay,
  takingLanded,
  type CrewState,
  type TaskRecord,
} from "./state.ts";

/** What a piece's row on *Needs you* says of it; `null`: nothing, its state tells. */
const ROW_STANDS: Readonly<Record<CrewAttention["kind"], CrewPieceStands | null>> = {
  question: "asks",
  "landing-wait": "review",
  "ready-to-land": "review",
  plan: null,
  "show-on-dev": null,
  parked: "broke",
  "cant-start": "broke",
  conflict: "broke",
  "check-failed": "broke",
  stalled: "broke",
  "review-wait": "review",
  "sent-back": null,
  "dependency-gone": "broke",
  "dependency-elsewhere": "broke",
  "copy-missing": null,
  "conversation-copy": null,
  interrupted: "broke",
  "deploy-unreadable": null,
  "draft-refused": null,
  "draft-follow-refused": null,
  "draft-copy-behind": null,
  "delivery-failed": null,
  "stands-still": null,
  "nothing-planned": null,
  "finish-left": null,
  "usage-limit": null,
};

export const pieceStands = (
  state: CrewState,
  task: TaskRecord,
  needs: ReadonlyArray<Pick<CrewAttention, "kind" | "taskId">>,
  /** The deliveries the Mate's update holds back (`CrewView.heldForUpdate`). */
  held: ReadonlyArray<string> = [],
): CrewPieceStands => {
  const at = task.state;
  switch (at) {
    case "landed":
      return "in";
    case "answered":
    case "reviewed":
    case "proposed":
      return at;
    case "discarded":
      return task.leftByStop === true ? "next" : "dropped";
  }
  const asked = needs.find((need) => need.taskId === task.id && ROW_STANDS[need.kind] !== null);
  if (asked !== undefined) return ROW_STANDS[asked.kind]!;
  const works = isWorking(state, task.owner, held);
  switch (at) {
    case "queued":
      return "next";
    case "parked":
      return stopWithLead(state, task) ? "with-lead" : "broke";
    case "blocked":
      if (task.report?.needs === "mate") return "asks-mate";
      // With no row it is the lead's to answer, or its run's stop settled it.
      return state.run?.state === "stopped" && task.runId !== null ? "started" : "asks-lead";
    case "working":
    case "rework":
      return works ? "building" : "started";
    case "merging":
      return takingLanded(task) ? (works ? "building" : "started") : "checking";
    case "checking":
    case "ready":
    case "landing":
      return "checking";
    case "review":
      return !reviewUnderWay(state, task) && leadReviews(state) ? "lead-reviews" : "checking";
    case "waiting-on-you":
      return "review";
  }
};
