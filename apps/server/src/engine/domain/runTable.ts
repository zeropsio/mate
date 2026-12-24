/**
 * The run's lifecycle as data: each move a run makes, the states it may leave and the one it
 * enters. `evolve` reads where a move lands, and `StepBuilder.emit` refuses a move from a state
 * the table does not list, so no rule moves a run along an edge nobody declared. `RunQueued` is
 * a run's birth: it leaves no state, the run does not exist before it.
 *
 * @module engine/domain/runTable
 */
import type { RunState } from "@t3tools/contracts";

import type { EventDraft } from "./command.ts";

export const RUN_MOVES = {
  RunQueued: { from: [], to: "queued" },
  RunAdmitted: { from: ["queued"], to: "admitted" },
  RunSending: { from: ["admitted"], to: "sending" },
  // A turn the agent opened itself starts the run admitted for it, which sent nothing.
  RunStarted: { from: ["admitted", "sending"], to: "running" },
  RunWaiting: { from: ["running"], to: "waiting" },
  RunResumed: { from: ["waiting"], to: "running" },
  // To the queue's head: a preparation the agent's own turn overtook, a send that never left or was
  // cut, a turn a restart cut before the agent gave a sign of having read its message, a compaction
  // put before a message already waiting.
  RunRequeued: { from: ["queued", "admitted", "sending", "running"], to: "queued" },
  RunEnded: { from: ["queued", "admitted", "sending", "running", "waiting"], to: "ended" },
} as const satisfies Record<
  string,
  { readonly from: ReadonlyArray<RunState>; readonly to: RunState }
>;

type RunMove = keyof typeof RUN_MOVES;

const isRunMove = (draft: EventDraft): draft is Extract<EventDraft, { _tag: RunMove }> =>
  Object.hasOwn(RUN_MOVES, draft._tag);

/** Why the table refuses a draft's move of its run from the state it is in; null: it is declared. */
export const undeclaredMove = (
  runs: Readonly<Record<string, { readonly state: RunState } | undefined>>,
  draft: EventDraft,
): string | null => {
  if (!isRunMove(draft)) return null;
  const from: ReadonlyArray<RunState> = RUN_MOVES[draft._tag].from;
  const current = runs[draft.runId]?.state;
  const declared = current === undefined ? from.length === 0 : from.includes(current);
  return declared
    ? null
    : `${draft._tag} from ${current ?? "no run"} is not in the run's table (${draft.runId})`;
};
