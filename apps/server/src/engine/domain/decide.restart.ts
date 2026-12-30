/**
 * A restart: what the cut run becomes and whether a continuation follows.
 *
 * @module engine/domain/decide.restart
 */
import {
  wakeId as deriveWakeId,
  type EffectId,
  type MateRestart,
  type RunId,
} from "@t3tools/contracts";

import { activeRun, crewCarriesOn, type ConversationState, type RunRecord } from "./state.ts";
import { endsWithServer, type StepBuilder, isLive } from "./decide.step.ts";
import { sessionClosed } from "./decide.sessions.ts";
import { reopenCarried, reopenUntaken, waitsOnQuestion } from "./decide.carried.ts";
import { settleDriverAnswer } from "./decide.questions.ts";
import { saysUnheard, unheardRun, waitsInTurn } from "./decide.queue.ts";
import {
  continueText,
  admitNext,
  dispatch,
  endRun,
  markWaiting,
  sendAgain,
  updatePerson,
} from "./decide.runs.ts";

/**
 * How many restarts in a row may cut a run's work before it is no longer continued: by then the
 * work itself may be what brings the server down, and continuing it again would loop.
 */
const CUTS_IN_A_ROW = 3;
const CUT_TOO_OFTEN = `cut by ${CUTS_IN_A_ROW} restarts in a row`;

/**
 * How many restarts in a row cut the work a run carries: its own cut, and each it continues. One
 * whose agent showed nothing yet was cut at every send of it.
 */
const cutsInARow = (state: ConversationState, run: RunRecord): number => {
  let cuts = unheardRun(state, run) ? Math.max(1, run.sendAttempts) : 1;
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

/** What cut a message's send, as its next send tells the agent (`RunRequeued.resentAfter`). */
export const RESTARTED = "a server restart";

const UNREAD_THRICE = "The server restarted three times before the agent read the message.";

/** Why a cut run waiting on its person's answer is not continued: their answer goes on with it. */
export const QUESTION_WAITS = "its question waits for your answer";

/** Why a cut run goes on no more, or null when every guard passes. */
export const continuationRefusal = (state: ConversationState, run: RunRecord): string | null => {
  if (state.archived) return "archived";
  if (cutsInARow(state, run) >= CUTS_IN_A_ROW) return CUT_TOO_OFTEN;
  if (run.maintenance) return "a maintenance turn";
  // A message of the person's the agent never read, or a limit's resume saying one, is no work a
  // newer one replaces: both are theirs to have answered, in the order they came.
  if (state.lastPersonSeq > run.sinceSeq && !(unheardRun(state, run) && saysUnheard(state, run)))
    return "a newer person message";
  // The person's answer goes on with it, as their message: a continuation would go on without it.
  if (waitsOnQuestion(state, run)) return QUESTION_WAITS;
  return null;
};

const record = (b: StepBuilder, id: EffectId, reason: string): void => {
  const effect = b.state.effects[id];
  if (effect === undefined) return;
  const outcome = { kind: "cut", reason } as const;
  b.emit({ _tag: "EffectOutcomeRecorded", effectId: id, kind: effect.kind, outcome });
  if (effect.kind === "provider.respond") settleDriverAnswer(b, id, outcome);
};

/**
 * The calls still in flight in the record that die with a server. The boot lists the ones its
 * outbox holds; one whose row was closed before the conversation heard of it is in no list.
 */
const lostEffects = (state: ConversationState): ReadonlyArray<EffectId> =>
  Object.values(state.effects)
    .filter((effect) => endsWithServer(effect.kind))
    .map((effect) => effect.id);

/** The item of an answer whose steer a restart cut: its question asks for it again, so it never goes again itself. */
const unanswered = (b: StepBuilder, steer: EffectId): void => {
  const item = b.state.items[steer.slice(0, steer.indexOf("/e/provider.steer/"))];
  if (item?.body.kind !== "person") return;
  b.emit({
    _tag: "ItemUpdated",
    runId: item.runId,
    itemId: item.id,
    body: { ...item.body, delivery: { state: "unknown", at: b.now } },
  });
};

/**
 * What a restart leaves of the conversation. The run it cut goes on: one whose agent gave no sign of
 * having read its message goes again as itself, with that message's words, files and mode, and one
 * at work is continued by a run that joins it. A session keeps what the agent answered and may hold
 * nothing of a message its driver had only just taken, so "continue" would leave that one unanswered.
 */
export const recovered = (
  b: StepBuilder,
  cutEffects: ReadonlyArray<EffectId>,
  unstartedEffects: ReadonlyArray<EffectId>,
  words: string | undefined,
  restart: MateRestart | undefined,
  lastWords: { readonly runId: RunId; readonly tail: string } | undefined,
): void => {
  // Read before the close itself is recorded cut, which ends the closing.
  const closedByStop = b.state.closing?.reason === "stop";
  const answered = activeRun(b.state);
  if (answered !== undefined && answered.stopAsked === null) {
    const [asks] = reopenUntaken(b, answered);
    // Its run waits on it once more: it is not continued without the answer.
    if (asks !== undefined && answered.state === "running") markWaiting(b, answered, asks.id);
  }
  const neverSent = new Set<string>();
  const steers: Array<readonly [EffectId, string]> = [];
  const listed = new Set([...cutEffects, ...unstartedEffects]);
  const unlisted = lostEffects(b.state).filter((id) => !listed.has(id));
  for (const [ids, reason] of [
    [[...cutEffects, ...unlisted], "the server restarted"],
    [unstartedEffects, "the server restarted before it was tried"],
  ] as const) {
    for (const id of ids) {
      const effect = b.state.effects[id];
      const carried = effect?.kind === "provider.steer" ? b.state.answering[id] : undefined;
      if (effect?.kind === "provider.steer" && carried === undefined) {
        // A message on its way into the turn: settled once the session's end has read it so.
        steers.push([id, reason]);
        continue;
      }
      record(b, id, reason);
      if (effect?.kind === "provider.send" && effect.runId !== null && ids === unstartedEffects)
        neverSent.add(effect.runId);
      if (carried !== undefined) {
        // An answer steered into a turn the restart cut may not have arrived, and nothing sends it
        // again: the person answers again.
        unanswered(b, id);
        reopenCarried(b, carried, "The server restarted before the agent took the answer.");
      }
    }
  }
  const run = activeRun(b.state);
  const crewRun = run !== undefined && crewCarriesOn(b.state);
  // A crewmate's turn its crew was stopping ends cut: its crew holds it, or sends it again.
  const crewsStop = crewRun && run.stopAsked?.crew !== false;
  // A Stop outlives the restart: the run it was asked of ends stopped, and what a close of its was
  // ending ends as stopped, never as lost.
  const stopAsked = run !== undefined && isLive(run) && !crewsStop ? run.stopAsked : null;
  const stopped = stopAsked !== null || closedByStop;
  if (run !== undefined && stopAsked !== null) {
    const unsent = neverSent.has(run.id) ? "refused" : "unknown";
    endRun(b, run, { kind: "stopped", by: stopAsked.by }, "inferred-from-restart", unsent);
  } else if (run !== undefined && run.state === "sending" && neverSent.has(run.id) && !crewRun) {
    // Its send never started: nothing reached the agent, so it goes again, as it was.
    sendAgain(b, run, { reason: "the server restarted before it was sent" });
  } else if (run !== undefined && isLive(run)) {
    // A crewmate's run ends cut with no continuation: its crew sends it again, or holds.
    const refusal = crewRun ? null : continuationRefusal(b.state, run);
    const unheard = !crewRun && unheardRun(b.state, run);
    const lost = unheard && !waitsInTurn(run);
    if (unheard && refusal === null) {
      const reason = "the server restarted before the agent showed it had read the message";
      // One still waiting in the agent's own turn never left: it goes as if for the first time.
      sendAgain(b, run, waitsInTurn(run) ? { reason } : { reason, resentAfter: RESTARTED });
      return afterRestart(b, steers);
    }
    // Its turn began, and nothing says that the agent read it: it never reads as answered.
    if (lost && run.state === "running" && run.stopAsked === null) updatePerson(b, run, "unknown");
    endRun(
      b,
      run,
      lost && refusal === CUT_TOO_OFTEN
        ? // Nothing sends it again by itself: its person is told, and Try again says it again.
          { kind: "crashed", reason: UNREAD_THRICE }
        : {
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
        text: continueText(
          run.lastSaid?.kind === "answer" && lastWords?.runId === run.id
            ? { lastSaid: { kind: "answer", tail: lastWords.tail } }
            : run,
        ),
      });
    }
  }
  afterRestart(b, steers, stopped);
};

/** The session is gone with the server, and the queue goes on. */
const afterRestart = (
  b: StepBuilder,
  steers: ReadonlyArray<readonly [EffectId, string]>,
  stopped = false,
): void => {
  if (b.state.session !== null) {
    sessionClosed(b, b.state.session.id, stopped ? "stop" : "restart");
  }
  for (const [id, reason] of steers) record(b, id, reason);
  const admitted = activeRun(b.state);
  if (admitted?.state === "admitted") {
    // Its admission, requeued with the replay-safe work, still settles first.
    if (admitted.prepare !== "done") return dispatch(b, admitted);
    // One settled before the restart was judged on a login that may have changed with it.
    sendAgain(b, admitted, { reason: "the server restarted before it was sent" });
  }
  admitNext(b);
};
