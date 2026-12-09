import type { HqWorkReach } from "@t3tools/shared/hqWork";

import { STOP_WORDS, WORK_PHASE, type WorkState } from "../phaseWords.ts";
import type { WorkStanding } from "./workCard.ts";
import type { WorkStep } from "./workStep.ts";

const rungNames = {
  "working-on": STOP_WORDS[0],
  checked: STOP_WORDS[1],
  merged: STOP_WORDS[2],
  live: STOP_WORDS[3],
} as const;

const rungOrder = Object.keys(rungNames) as ReadonlyArray<keyof typeof rungNames>;

export type WorkRungTone = WorkStep["tone"] | "your-turn" | "unknown";

/**
 * The signal for Work's current position, also used in compact change summaries. A change GitHub's
 * lost connection blocks (C13) failed nothing: it waits on whoever HQ asks to reconnect, as the
 * menu and the pill read the same step.
 */
export function workRungTone(row: WorkStep): WorkRungTone {
  if (row.cell === "unknown" || row.cell === "L3" || row.cell === "M10" || row.cell === "M16")
    return "unknown";
  if (row.tone !== "quiet") return row.tone;
  if (row.cell === "C8" || row.cell === "M14b") return "failed";
  return row.waits ? "your-turn" : "quiet";
}

/**
 * The rung ink of a work as its card stands it (`cardStanding`, a Draft's mark): failed only where
 * its card stands failed, the reader's turn where its step is theirs, busy while work runs at its
 * stop, else quiet. A row that stands a Draft beside its card reads this, never its step's rung.
 */
export function standingRungTone(
  standing: Pick<WorkStanding, "tone" | "pulse" | "waits">,
): WorkRungTone {
  if (standing.tone === "failed") return "failed";
  if (standing.waits) return "your-turn";
  return standing.pulse ? "busy" : "quiet";
}

/**
 * Whether a work's line has a Live stop: only where HQ says this work can reach Production
 * (`reach`), or it is live. Where HQ has not said, it has none.
 */
export function workLiveStop(
  state: WorkState | "unknown" | undefined,
  reach: HqWorkReach | undefined,
): boolean {
  return state === "live" || reach?.production === true;
}

/**
 * The line on a work card, lit at the recorded phase. Backlog leaves it unlit. Only work HQ says
 * can reach Production has a Live stop (`workLiveStop`), and ended work has an outcome instead of
 * a line.
 */
export function workLine(state: WorkState, reach: HqWorkReach | undefined) {
  const phase = WORK_PHASE[state];
  const ids = phase === null ? [] : workLiveStop(state, reach) ? rungOrder : rungOrder.slice(0, 3);
  return {
    stops: ids.map((id) => ({ id, name: rungNames[id] })),
    at: (phase ?? 0) - 1,
  };
}
