import { isRefusedAttempt } from "@t3tools/contracts";

import { UNRESPONSIVE_RUN } from "../update/NativeResume.ts";
import { hasPendingAnswer, remainingWaits } from "./domain/decide.questions.ts";
import {
  isAskedAgainByMessage,
  type ConversationState,
  type OpenRequest,
  type RunRecord,
} from "./domain/state.ts";

type IdleRun = Pick<RunRecord, "end" | "state" | "admittedAt" | "startedAt" | "unresponsiveSince">;
type IdleRequest = Pick<OpenRequest, "runId" | "dismissible" | "kind" | "asked" | "byHelper">;

/** Ready sessions and untouched queued runs are safe; work under way and unsettled writes are not. */
type IdleState = Pick<
  ConversationState,
  "activeRunId" | "queue" | "closing" | "wakes" | "reportsDue" | "items" | "answering" | "session"
> & {
  readonly runs: Readonly<Record<string, IdleRun>>;
  readonly requests: Readonly<Record<string, IdleRequest>>;
  readonly effects: Readonly<Record<string, unknown>>;
};

/**
 * If recovery can ask every remaining question again, the update leaves the active session open.
 * Closing it before the restart would end the run as a crash.
 */
const waitsOnQuestion = (state: Pick<IdleState, "activeRunId" | "runs" | "requests">): boolean => {
  const id = state.activeRunId;
  if (id === null || state.runs[id]?.state !== "waiting") return false;
  const waits = remainingWaits(state, id);
  return waits.length > 0 && waits.every(isAskedAgainByMessage);
};

/**
 * The active run's turn is marked unresponsive and no call of it is open, so nothing of it is at
 * work. A forced update passes it (`overridableBlocker`), and the restart continues the run.
 */
const isUnresponsive = (state: Pick<IdleState, "activeRunId" | "runs" | "items">): boolean => {
  const id = state.activeRunId;
  const run = id === null ? undefined : state.runs[id];
  if (run?.state !== "running" || run.unresponsiveSince === null) return false;
  return !Object.values(state.items).some((item) => item.runId === id && item.body.kind === "call");
};

/** The open turn is the restart's to cut, so the update's idle close leaves its session alone. */
export const leftToRestart = (
  state: Pick<IdleState, "activeRunId" | "runs" | "requests" | "items">,
): boolean => waitsOnQuestion(state) || isUnresponsive(state);

/**
 * Whether a restart would close a native session the conversation's next one resumes: a session
 * open now, the engine's own or one the provider still holds, on the thread its next session opens
 * on. Only such a session's resume is the update's to prove. One already closed opens the next
 * from its stored binding whether or not the Mate restarts in between, so a restart loses nothing
 * of it: an archived conversation, or one on a driver this Mate no longer runs, holds no update.
 */
export const restartClosesSession = (
  state: Pick<ConversationState, "session">,
  thread: string,
  providerHolds: boolean,
): boolean => state.session?.nativeRef === thread || providerHolds;

/**
 * A run that has not ended and is neither active nor untouched in the queue. A queued run is safe
 * whatever holds the queue: the record keeps it, and the restart admits it (`recovered`).
 */
const hasAcceptedRun = (state: IdleState): boolean =>
  state.queue.some((id) => state.runs[id] === undefined) ||
  Object.entries(state.runs).some(
    ([id, run]) =>
      run.end === null &&
      id !== state.activeRunId &&
      !(
        run.state === "queued" &&
        run.admittedAt === null &&
        run.startedAt === null &&
        state.queue.some((queued) => queued === id)
      ),
  );

export const engineStateBlockers = (state: IdleState): ReadonlyArray<string> => {
  const blockers: string[] = [];
  const left = waitsOnQuestion(state);
  if (state.activeRunId !== null && !left)
    blockers.push(isUnresponsive(state) ? UNRESPONSIVE_RUN : "active run");
  if (hasAcceptedRun(state)) blockers.push("accepted run");
  const held = remainingWaits(state).some(
    (request) => !left || request.runId !== state.activeRunId,
  );
  if (held || hasPendingAnswer(state)) blockers.push("open request");
  if (Object.keys(state.effects).length > 0) blockers.push("unsettled effect");
  if (state.closing !== null) blockers.push("session closing");
  // The engine waits for the agent's own turn on what it finished: a restart would lose it.
  const awaited = Object.values(state.wakes).some((wake) => wake.kind === "agent-turn-due");
  if (state.reportsDue.length > 0 && awaited) {
    blockers.push("finished background work its agent has not taken up");
  }
  return blockers;
};

/**
 * When the conversation's latest worked run ended: the state keeps the last ended one. A run the
 * provider refused for a usage limit, or admission refused for its login, did no work and leaves
 * nothing to settle, so it counts none: otherwise a run refused again every few seconds would keep
 * the quiet minute from ever passing, and hold off the very update that fixes it.
 */
export const lastRunEndedAt = (state: Pick<ConversationState, "runs">): number | undefined => {
  let latest: number | undefined;
  for (const run of Object.values(state.runs)) {
    if (run.end?.kind === "usage-limit" || isRefusedAttempt(run.end)) continue;
    if (run.endedAt !== null && (latest === undefined || run.endedAt > latest))
      latest = run.endedAt;
  }
  return latest;
};
