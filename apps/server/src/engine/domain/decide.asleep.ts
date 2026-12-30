/**
 * A turn asleep on a question its person dismissed (Codex waits for input inside it).
 *
 * The person's next message goes into it. Another's (a Mate's, a taken task's brief) waits behind
 * it, and nobody would ever end it: so once the turn has shown nothing for the watchdog's time and
 * someone waits, the engine ends it itself.
 *
 * @module engine/domain/decide.asleep
 */
import type { RunEnd, SessionId } from "@t3tools/contracts";

import { workLives } from "./decide.lostWork.ts";
import { nextQueued } from "./decide.queue.ts";
import { paused, type StepBuilder } from "./decide.step.ts";
import { activeRun, type ConversationState, type RunRecord } from "./state.ts";

/** The turn still sleeping on a dismissed question, while it lives on the current session. */
export const sleepingTurn = (
  state: ConversationState,
): { readonly run: RunRecord; readonly sessionId: SessionId } | undefined => {
  const run = activeRun(state);
  const { session } = state;
  if (
    run === undefined ||
    !run.awaitsMessage ||
    run.stopAsked !== null ||
    state.closing !== null ||
    session === null
  )
    return undefined;
  if (run.state !== "running" && run.state !== "waiting") return undefined;
  if (run.sessionId !== session.id) return undefined;
  return { run, sessionId: session.id };
};

/**
 * Whether a turn sleeps for good: silent for the watchdog's time, no call or background work of it
 * running. Sooner it may still work on: an agent that asks by message need not stop for the answer.
 */
export const asleep = (state: ConversationState, run: RunRecord): boolean =>
  sleepingTurn(state)?.run.id === run.id &&
  run.state === "running" &&
  run.unresponsiveSince !== null &&
  !workLives(state) &&
  !Object.values(state.items).some((item) => item.runId === run.id && item.body.kind === "call");

/** The turn to end: asleep, with someone waiting whom only its end lets go. */
const heldUpBy = (state: ConversationState): RunRecord | undefined => {
  const run = activeRun(state);
  if (run === undefined || !asleep(state, run)) return undefined;
  if (paused(state) || state.heldBy !== null || state.archived) return undefined;
  return nextQueued(state) === undefined ? undefined : run;
};

/** Ends the turn asleep in the step that makes it hold someone up: asked once, as no Stop. */
export const endAsleep = (b: StepBuilder, before: ConversationState): void => {
  const run = heldUpBy(b.state);
  if (run === undefined || heldUpBy(before)?.id === run.id) return;
  // The turn's second interrupt: a Stop's is its first.
  b.effect("provider.interrupt", run.id, 2, run.id, {
    runId: run.id,
    sessionId: run.sessionId,
    turn: run.turn,
    providerTurnId: run.providerTurnId,
  });
};

/**
 * How a turn asleep ends: a person's is over, they put its question aside. Anyone else's never got
 * its answer, and is never told it did.
 */
export const asleepEnd = (run: RunRecord): RunEnd =>
  run.principal.kind === "person"
    ? { kind: "completed" }
    : { kind: "failed", reason: "The question it waited on was dismissed.", next: null };
