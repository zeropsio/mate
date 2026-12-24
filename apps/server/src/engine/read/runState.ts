/** The turn presentation of engine evidence. The decider remains the authority for RunEnd. */
import { isRefusedAttempt, type Run, type RunEnd, type RunTurnState } from "@t3tools/contracts";

/**
 * How a run's end reads as a turn state; null for a run folded into another's turn, which had none
 * of its own, and for an end kind this build does not know. `settled`: the run was of HQ's notice
 * of a change that needs it no more (repaired without it, merged, closed), so nothing stands broken.
 */
export const turnStateOfEnd = (end: RunEnd, settled = false) => {
  switch (end.kind) {
    case "folded":
      return null;
    case "completed":
      return "completed";
    case "stopped":
    case "cut-by-restart":
    case "usage-limit":
      return "interrupted";
    case "failed":
      // A refused attempt never ran: no turn of the conversation broke.
      return settled || isRefusedAttempt(end) ? "interrupted" : "error";
    case "crashed":
      return settled ? "interrupted" : "error";
    default:
      return null;
  }
};

export const turnStateOf = (run: Pick<Run, "state" | "end">, settled = false): RunTurnState => {
  if (["admitted", "sending", "running", "waiting"].includes(run.state)) return "running";
  if (run.state !== "ended" || run.end === null) return null;
  return turnStateOfEnd(run.end, settled);
};

/** Queued messages and background jobs are not the run a Stop ends. */
export const runStatusOf = (view: {
  readonly activeRun: Pick<Run, "id"> | null;
  readonly lastEnded: Pick<Run, "end"> | null;
  /** Whether the notice `lastEnded` was of is settled (`turnStateOfEnd`). */
  readonly settled: boolean;
}): "running" | "error" | "ready" => {
  if (view.activeRun !== null) return "running";
  const end = view.lastEnded?.end ?? null;
  return end !== null && turnStateOfEnd(end, view.settled) === "error" ? "error" : "ready";
};
