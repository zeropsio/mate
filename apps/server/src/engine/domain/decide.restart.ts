/**
 * A restart: what the cut run becomes and whether a continuation follows.
 *
 * @module engine/domain/decide.restart
 */
import {
  RESTORED_FROM_BACKUP,
  wakeId as deriveWakeId,
  type EffectId,
  type MateRestart,
  type RunId,
} from "@t3tools/contracts";

import {
  activeRun,
  crewCarriesOn,
  toldOf,
  type ConversationState,
  type RunRecord,
} from "./state.ts";
import { type StepBuilder, isLive } from "./decide.step.ts";
import { sessionClosed } from "./decide.sessions.ts";
import { HELD_FOR_SEND, stoppedWorkWakeId } from "./decide.lostWork.ts";
import { reopenCarried, waitsOnQuestion } from "./decide.carried.ts";
import { continueText, resentText, admitNext, dispatch, endRun, sendAgain } from "./decide.runs.ts";

/**
 * How many restarts in a row may cut a run's work before it is no longer continued: by then the
 * work itself may be what brings the server down, and continuing it again would loop.
 */
const CUTS_IN_A_ROW = 3;

/** How many restarts in a row cut the work a run carries: its own cut, and each it continues. */
const cutsInARow = (state: ConversationState, run: RunRecord): number => {
  let cuts = 1;
  let at = run;
  while (
    at.trigger.kind === "wake" &&
    at.trigger.cause === "restart-continuation" &&
    at.joins !== null
  ) {
    const joined = state.runs[at.joins];
    if (joined?.end?.kind !== "cut-by-restart") break;
    cuts += 1;
    at = joined;
  }
  return cuts;
};

/**
 * Why nothing unfinished goes on after a restore: the backup was taken up to a day before the disk
 * was lost, and what it holds unfinished may have been sent, run and ended since.
 */
export { RESTORED_FROM_BACKUP };
/** What a run cut by a boot on a restored backup says, where the restart names no words of its own. */
export const RESTORED_WORDS = "The Mate was restored from a backup after its disk was lost.";

/** Why a cut run waiting on its person's answer is not continued: their answer goes on with it. */
export const QUESTION_WAITS = "its question waits for your answer";

/** Why a cut run is not continued, or null when every guard passes. */
export const continuationRefusal = (state: ConversationState, run: RunRecord): string | null => {
  if (state.archived) return "archived";
  if (cutsInARow(state, run) >= CUTS_IN_A_ROW) return `cut by ${CUTS_IN_A_ROW} restarts in a row`;
  if (run.stopAsked !== null) return "a Stop was asked";
  if (run.maintenance) return "a maintenance turn";
  if (state.lastPersonSeq > run.sinceSeq) return "a newer person message";
  // The person's answer goes on with it, as their message: a continuation would go on without it.
  if (waitsOnQuestion(state, run)) return QUESTION_WAITS;
  return null;
};

/**
 * A boot on a restored backup goes on with nothing: every run not ended ends cut, none is sent
 * again or continued, and a one-time wake already due does not fire, since each may have happened
 * after the backup was taken. The person sees each cut run and says again what still matters.
 */
const settleRestored = (
  b: StepBuilder,
  words: string | undefined,
  restart: MateRestart | undefined,
): void => {
  const end = {
    kind: "cut-by-restart",
    continuedBy: null,
    notContinued: RESTORED_FROM_BACKUP,
    words: words ?? RESTORED_WORDS,
    restart: { ...(restart ?? { cause: "restarted", at: null }), restored: true },
  } as const;
  const active = activeRun(b.state);
  if (active !== undefined) endRun(b, active, end, "inferred-from-restart");
  const queue = b.state.queue;
  for (const id of queue) {
    const queued = b.state.runs[id];
    if (queued !== undefined && queued.end === null)
      endRun(b, queued, end, "inferred-from-restart");
  }
  for (const wake of Object.values(b.state.wakes)) {
    if (wake.cron === null && wake.dueAt <= b.now) {
      b.emit({ _tag: "WakeCancelled", wakeId: wake.id, reason: RESTORED_FROM_BACKUP });
    }
  }
  if (b.state.session !== null) sessionClosed(b, b.state.session.id, "restart");
  admitNext(b);
  // Background work the session took with it is told with the person's next message, never in a
  // turn of its own: the note is held as a Stop's is, which nothing releases.
  const note = b.state.wakes[deriveWakeId(b.state.conversationId, "lost-work", "note")];
  if (note?.text != null) {
    const held = b.state.wakes[stoppedWorkWakeId(b)];
    b.emit({ _tag: "WakeCancelled", wakeId: note.id, reason: RESTORED_FROM_BACKUP });
    b.emit({
      _tag: "WakeArmed",
      wakeId: stoppedWorkWakeId(b),
      kind: "lost-work",
      dueAt: HELD_FOR_SEND,
      cron: null,
      principal: note.principal,
      joins: null,
      text: held?.text == null ? note.text : `${held.text} ${note.text}`,
    });
  }
};

export const recovered = (
  b: StepBuilder,
  cutEffects: ReadonlyArray<EffectId>,
  unstartedEffects: ReadonlyArray<EffectId>,
  words: string | undefined,
  restart: MateRestart | undefined,
  lastWords: { readonly runId: RunId; readonly tail: string } | undefined,
  restored = false,
): void => {
  const record = (id: EffectId, reason: string) => {
    const effect = b.state.effects[id];
    if (effect === undefined) return undefined;
    b.emit({
      _tag: "EffectOutcomeRecorded",
      effectId: id,
      kind: effect.kind,
      outcome: { kind: "cut", reason },
    });
    return effect;
  };
  for (const id of cutEffects) {
    // An answer steered into a turn the restart cut may not have arrived, and nothing sends it
    // again: the person answers again.
    const carried =
      b.state.effects[id]?.kind === "provider.steer" ? b.state.answering[id] : undefined;
    record(id, "the server restarted");
    if (carried !== undefined)
      reopenCarried(b, carried, "The server restarted before the agent took the answer.");
  }
  const neverSent = new Set<string>();
  for (const id of unstartedEffects) {
    const effect = record(id, "the server restarted before it was tried");
    if (effect?.kind === "provider.send" && effect.runId !== null) neverSent.add(effect.runId);
  }
  if (restored) return settleRestored(b, words, restart);
  const run = activeRun(b.state);
  const crewRun = run !== undefined && crewCarriesOn(b.state);
  if (run !== undefined && run.state === "sending" && neverSent.has(run.id) && !crewRun) {
    // Its send never started: nothing reached the agent, so it goes again, as it was.
    sendAgain(b, run, { reason: "the server restarted before it was sent" });
  } else if (run !== undefined && isLive(run)) {
    // A crewmate's run ends cut with no continuation: its crew sends it again, or holds.
    const refusal = crewRun ? null : continuationRefusal(b.state, run);
    endRun(
      b,
      run,
      {
        kind: "cut-by-restart",
        continuedBy: null,
        ...(refusal === null ? {} : { notContinued: refusal }),
        ...(words === undefined ? {} : { words }),
        ...(restart === undefined ? {} : { restart }),
      },
      "inferred-from-restart",
      neverSent.has(run.id) ? "refused" : "unknown",
    );
    if (refusal === null && !crewRun) {
      b.emit({
        _tag: "WakeArmed",
        wakeId: deriveWakeId(b.state.conversationId, "restart-continuation", run.id),
        kind: "restart-continuation",
        dueAt: b.now,
        cron: null,
        principal: run.principal,
        joins: run.id,
        // A send cut mid-flight may or may not have arrived: its own words go again, marked.
        text:
          run.state === "sending"
            ? resentText(toldOf(run), "a server restart")
            : continueText(
                run.lastSaid?.kind === "answer" && lastWords?.runId === run.id
                  ? { lastSaid: { kind: "answer", tail: lastWords.tail } }
                  : run,
              ),
      });
    }
  }
  if (b.state.session !== null) {
    sessionClosed(b, b.state.session.id, "restart");
  }
  const admitted = activeRun(b.state);
  if (admitted?.state === "admitted") {
    // Its admission, requeued with the replay-safe work, still settles first.
    dispatch(b, admitted);
    return;
  }
  admitNext(b);
};
