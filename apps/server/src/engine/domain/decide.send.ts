/**
 * A person's or a Mate's message, and Stop.
 *
 * @module engine/domain/decide.send
 */
import {
  type EffectId,
  type ItemId,
  itemId as deriveItemId,
  type Principal,
  effectId as deriveEffectId,
  runId as deriveRunId,
  type RunId,
  SIGNED_IN_WAKE,
  startsForPerson,
  WORK_ALIVE,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import {
  activeRun,
  type ConversationState,
  crewCarriesOn,
  neverLetStart,
  ownWords,
  type RunRecord,
} from "./state.ts";
import { calledWith, toldWith } from "./told.ts";
import { ENGINE_ACTOR, Rejected, type StepBuilder, isLive } from "./decide.step.ts";
import { sleepingTurn } from "./decide.asleep.ts";
import { workLives } from "./decide.lostWork.ts";
import {
  anotherSigner,
  turnDueWakeId,
  closeSession,
  armStop,
  STOP_LIMIT_MS,
} from "./decide.sessions.ts";
import { cutWork, queueRun, sayAgain } from "./decide.queue.ts";
import { admitNext, endRun, actsForSomeone, refuseAnothers } from "./decide.runs.ts";
import { applyTurnSettings, refuseOverWork } from "./decide.settings.ts";
import { steerInto, steerSession, steerWords } from "./decide.steer.ts";
import { loginBrief } from "./loginBrief.ts";
import { takenBrief } from "./decide.taskChange.ts";
import { agentAtLimit, cancelUsageWakes, tryPastLimit } from "./decide.usage.ts";
import { isUsageWake } from "./evolve.ts";
import { steeredFrom, TYPED } from "./itemFrom.ts";

const sendTarget = (b: StepBuilder, command: Extract<Command, { _tag: "Send" }>) => {
  if (command.into === undefined) {
    // A turn being stopped takes nothing more.
    const asleep = b.state.closing === null ? sleepingTurn(b.state) : undefined;
    return asleep?.run.stopAsked === null ? asleep : undefined;
  }
  const { principal } = b.envelope;
  if (
    principal.kind !== "person" ||
    command.interactionMode === "plan" ||
    command.continues !== undefined
  )
    return;
  const live = activeRun(b.state);
  if (!live || (live.state !== "running" && live.state !== "waiting")) return;
  if (live.stopAsked !== null || b.state.closing !== null) return;
  // A turn asleep on a dismissed question cannot finish until the person's reply reaches it.
  if (command.into === "queue" && !live.awaitsMessage) return;
  const session = steerSession(b.state, live, command.attachments ?? []);
  if (typeof session === "string" || anotherSigner(session, principal)) return;
  return { run: live, sessionId: session.id };
};

/** An answer by message needs the steer's effect to know when the answer arrives. */
export const send = (
  b: StepBuilder,
  command: Extract<Command, { _tag: "Send" }>,
): EffectId | undefined => {
  actsForSomeone(b);
  if (b.state.archived) throw new Rejected("archived");
  const attachments = command.attachments ?? [];
  if (command.text.trim() === "" && attachments.length === 0) throw new Rejected("empty-message");
  const before = agentAtLimit(b.state) ?? b.state.agent?.instanceId;
  applyTurnSettings(b, command.settings);
  const pickedAnother = before !== undefined && b.state.agent?.instanceId !== before;
  // A press that goes on with the run that broke off joins it: it works on what that run did.
  const continues =
    command.continues === undefined ? undefined : continuable(b.state, command.continues);
  // The agent hears the context with the words; the person's item keeps only what they typed.
  const from = command.from ?? TYPED;
  const told = calledWith(
    command.told ??
      (command.maintenance === true || command.card !== undefined
        ? command.text
        : toldWith(command.text, command.context)),
    from,
  );
  const taskId = takenBrief(b, from);
  const target = from.kind !== "mate" && taskId === undefined ? sendTarget(b, command) : undefined;
  // Only a turn of its own may need another session; the one at work takes these words as it is.
  if (target === undefined) refuseOverWork(b);
  if (target !== undefined) {
    const { run, sessionId } = target;
    const words = run.awaitsMessage ? told : steerWords(b, run, told);
    return steerInto(
      b,
      run,
      sessionId,
      command.text,
      attachments,
      words,
      steeredFrom(from),
      command.own,
    );
  }
  const ordinal = b.state.nextRunOrdinal;
  const item = deriveItemId(deriveRunId(b.state.conversationId, ordinal), 1);
  const run = queueRun(b, {
    trigger: () => ({ kind: "person", itemId: item }),
    joins: continues?.id ?? null,
    principal: b.envelope.principal,
    maintenance: command.maintenance === true,
    text: told,
    ...(command.interactionMode === undefined ? {} : { interactionMode: command.interactionMode }),
    ...(command.locale === undefined ? {} : { locale: command.locale }),
    ...(command.about === undefined ? {} : { about: command.about }),
    ...(command.card === undefined || attachments.length === 0 ? {} : { attachments }),
  });
  if (continues !== undefined) sayAgain(b, b.run(run));
  if (taskId !== undefined) {
    b.emit({
      _tag: "TaskTakeHeld",
      taskId,
      runId: run,
      fromHq: command.takenFromHq === true,
      ...(command.take === undefined ? {} : { take: command.take }),
    });
  }
  b.emit({
    _tag: "ItemOpened",
    runId: run,
    itemId: item,
    key: null,
    by:
      command.card === undefined
        ? { kind: "person", principal: b.envelope.principal }
        : ENGINE_ACTOR,
    body:
      command.card === undefined
        ? {
            kind: "person",
            text: command.text,
            attachments: [...attachments],
            ...(command.own === undefined ? {} : { own: command.own }),
            sendId: b.envelope.commandId,
            from,
            delivery: { state: "queued", at: null },
          }
        : { kind: "note", text: command.text, streaming: false, answer: false, card: command.card },
  });
  if (command.card !== undefined) {
    // The card is whole as it is sent: closed at once, as a seam is.
    b.emit({
      _tag: "ItemClosed",
      runId: run,
      itemId: item,
      body: {
        kind: "note",
        text: command.text,
        streaming: false,
        answer: false,
        card: command.card,
      },
    });
  }
  b.result = { ...b.result, itemId: item };
  if ((b.state.pausedUntil === "unknown" || pickedAnother) && from.kind !== "mate") {
    // A limit whose reset nobody knows holds the queue until its probe or the person: they wrote.
    // One met on the agent they left holds nothing of the agent they wrote to.
    // The press answers with their message, also where one the limit left unread goes first.
    const { result } = b;
    tryPastLimit(b, "the person wrote again");
    b.result = result;
    return undefined;
  }
  admitNext(b);
  return undefined;
};

/**
 * The run a person's press goes on with (`Send.continues`): one that broke off (failed, crashed, or
 * cut by a restart) while no run but the engine's own housekeeping came after it. A press too late
 * is refused, never sent as a message of its own: `run-continued` when a run already goes on with
 * it (the press made twice, Continue after the restart's own continuation), else
 * `nothing-to-continue`. Whoever presses acts as themselves: the run it starts is theirs, and
 * joining carries only what the broken-off run worked on.
 */
export const continuable = (state: ConversationState, id: RunId): RunRecord => {
  const run = state.runs[id];
  const end = run?.end;
  if (run === undefined || run.state !== "ended" || end == null) {
    throw new Rejected("nothing-to-continue");
  }
  // A resume queued later may have run first: what came after is what ended after it, or waits.
  // A message taken back before its turn was let start is nothing that came.
  const ended = state.endedRuns.indexOf(run.id);
  const after = Object.values(state.runs).filter(
    (other) =>
      !other.maintenance &&
      !neverLetStart(other) &&
      (other.state !== "ended" || state.endedRuns.indexOf(other.id) > ended),
  );
  const continued =
    (end.kind === "cut-by-restart" && end.continuedBy !== null) ||
    after.some((other) => other.joins === run.id);
  if (continued) throw new Rejected("run-continued");
  const broke = end.kind === "failed" || end.kind === "crashed" || end.kind === "cut-by-restart";
  if (!broke || after.length > 0) throw new Rejected("nothing-to-continue");
  return run;
};

/**
 * The brief an expired sign-in refused starts again as itself: a run of the engine's that joins it
 * and says its words, with no message of its own.
 */
export const startBriefAgain = (
  b: StepBuilder,
  command: Extract<Command, { _tag: "StartBriefAgain" }>,
): void => {
  const brief = loginBrief(b.state, command.runId, b.now);
  const { principal, commandId } = b.envelope;
  if (
    brief === undefined ||
    brief.take !== command.take ||
    principal.kind !== "person" ||
    brief.principal.subject !== principal.subject ||
    commandId !== brief.commandId
  )
    throw new Rejected("nothing-to-continue");
  queueRun(b, {
    trigger: () => ({ kind: "wake", cause: SIGNED_IN_WAKE, wakeId: null }),
    joins: command.runId,
    principal,
    maintenance: false,
    text: "",
    interactionMode: b.run(command.runId).interactionMode,
  });
  admitNext(b);
};

export const releaseTaskTake = (
  b: StepBuilder,
  command: Extract<Command, { _tag: "ReleaseTaskTake" }>,
): void => {
  const { taskId, runId } = command;
  const held = cutWork(b.state);
  const runs = Object.values(b.state.runs).filter(
    (candidate) =>
      candidate.stopAsked === null &&
      (candidate.state !== "ended" || held.includes(candidate)) &&
      continuesTake(b.state, candidate, runId, taskId),
  );
  b.emit({ _tag: "TaskTakeReleased", taskId, runId });
  dropUntoldStarts(b, taskId);
  // The person took the task from its Mate: its run stops, queued, at work or waiting to go on, as
  // their Stop would.
  for (const run of runs) {
    if (run.state !== "ended") stop(b, run.id);
  }
  const cut = runs.filter((run) => held.includes(run));
  if (cut.length > 0) stopCut(b, cut);
};

/** A start HQ has not heard yet, sent later, would start the task's next take before its brief. */
const dropUntoldStarts = (b: StepBuilder, taskId: string): void => {
  for (const run of Object.values(b.state.runs)) {
    if (run.taskId !== taskId) continue;
    for (let sent = 1; sent <= run.sendAttempts; sent++) {
      const effect = b.state.effects[deriveEffectId(run.id, "task.started", sent)];
      if (effect === undefined) continue;
      const outcome = { kind: "cut", reason: "HQ ended the take" } as const;
      b.emit({ _tag: "EffectOutcomeRecorded", effectId: effect.id, kind: effect.kind, outcome });
    }
  }
};

/** Whether a crew asks for this Stop and keeps what its crewmate had not read (`RunStopAsked`). */
const crewAsks = ({ envelope: { command, principal } }: StepBuilder): boolean =>
  (command._tag === "Stop" ? command.crew : undefined) ?? principal.kind === "engine";

/** Records that this Stop asked the run to stop, and in a crewmate's conversation whose Stop it is. */
const askStop = (b: StepBuilder, run: RunRecord, effectId: EffectId | null = null): void => {
  b.emit({
    _tag: "RunStopAsked",
    runId: run.id,
    by: b.envelope.principal,
    effectId,
    ...(crewCarriesOn(b.state) ? { crew: crewAsks(b) } : {}),
  });
};

/** Ends cut work before it goes on by itself; nothing of it runs. */
const stopCut = (b: StepBuilder, held: ReadonlyArray<RunRecord>, answers = held[0]): void => {
  for (const run of held) askStop(b, run);
  liftIdlePause(b);
  if (answers === undefined) return stopWork(b);
  b.result = { ...b.result, runId: answers.id };
  // What the cut turn left running goes with it, unless a turn of the agent's own runs there.
  if (b.state.activeRunId === null && b.state.closing === null && worksOn(b))
    closeSession(b, "stop");
  admitNext(b);
};

/** Several turns can join the same run when its helpers finish separately. */
const continuesTake = (
  state: ConversationState,
  run: RunRecord,
  id: RunId,
  taskId: string,
): boolean => {
  if (run.id === id) return true;
  const { joins, trigger } = run;
  if (joins === null) return false;
  const follows =
    (startsForPerson(trigger) && run.taskId === taskId) ||
    (trigger.kind === "wake" &&
      (isUsageWake(trigger.cause) ||
        trigger.cause === "restart-continuation" ||
        (trigger.cause === "self" && run.taskId === taskId)));
  if (!follows) return false;
  const previous = state.runs[joins];
  return joins === id || (previous !== undefined && continuesTake(state, previous, id, taskId));
};

/** Whether the session works on with no turn running, or its agent's own turn is still to come. */
const worksOn = (b: Pick<StepBuilder, "state"> & Partial<Pick<StepBuilder, "envelope">>): boolean =>
  b.state.session !== null &&
  (b.envelope?.wokenHelper === true ||
    workLives(b.state) ||
    b.state.wakes[turnDueWakeId(b)] !== undefined);

/**
 * A Stop with no turn running stops what the Mate still does: the helpers and background work
 * living on in the session its turn ended in, and the turn its agent would open on its own to take
 * a finished helper's result. Nothing stops an agent's background work piece by piece across
 * drivers (`stopOneWork` asks the ones that can), so the session closes (V1's Claude Stop is the
 * same hard boundary); its work ends as stopped, and the next message resumes the conversation on a
 * new session.
 */
const stopWork = (b: StepBuilder): void => {
  if (!worksOn(b)) throw new Rejected("run-not-running");
  if (b.state.closing !== null) {
    throw new Rejected(
      b.state.closing.reason === "stop" ? "stop-already-asked" : "run-not-running",
    );
  }
  const served = Object.values(b.state.items).findLast(
    (item) => item.body.kind === "work" && WORK_ALIVE.has(item.body.status),
  )?.runId;
  b.result = { ...b.result, ...(served == null ? {} : { runId: served }) };
  closeSession(b, "stop");
};

/**
 * A person's own message still waiting in the queue (no agent has it): typed or sent by a press, by
 * a person, never a task's brief, another Mate's message or the crew's.
 */
const waitingWords = (run: RunRecord): boolean => run.state === "queued" && ownWords(run);

/** Whether a run is a message of this very person. */
const wordsOf = (run: RunRecord, person: Principal): boolean =>
  ownWords(run) &&
  run.principal.kind === "person" &&
  person.kind === "person" &&
  run.principal.subject === person.subject;

/** Ends a waiting message's run before any agent has it: the person took it back. */
const withdrawRun = (b: StepBuilder, run: RunRecord): void => {
  askStop(b, run);
  endRun(b, b.run(run.id), { kind: "stopped", by: b.envelope.principal }, "stop-asked");
};

/**
 * The person takes back their message while it still waits, or while its session opens: its run ends
 * before any agent has it. Once an agent has it, taking it back is no Stop of the agent's work: it is refused.
 */
export const withdrawal = (run: RunRecord) => {
  if (run.state === "admitted" && run.folded.length === 0 && ownWords(run)) {
    return "requeue";
  } else if (!waitingWords(run)) {
    return null;
  }
  return "waiting";
};
export const withdraw = (b: StepBuilder, target: RunId): void => {
  const run = b.state.runs[target];
  if (run === undefined) throw new Rejected("unknown-run");
  refuseAnothers(b, run.principal);
  const eligible = withdrawal(run);
  if (eligible === "requeue") {
    // Its session still opens or its sender is still let in: it waits again first, so it reads as
    // taken back, never as a turn that was stopped.
    b.emit({ _tag: "RunRequeued", runId: run.id, reason: "its person takes it back" });
  } else if (eligible === null) {
    const sent = run.end?.kind === "folded" ? b.state.runs[run.end.into] : run;
    throw new Rejected(
      "run-not-running",
      sent?.state === "admitted" && ownWords(run)
        ? "It is on its way to the agent together with another message."
        : "Its agent has the message.",
    );
  }
  b.result = { ...b.result, runId: run.id };
  withdrawRun(b, b.run(run.id));
  liftIdlePause(b);
  admitNext(b);
};

/** A usage limit's pause whose own work was stopped lasts only while something waits it out. */
const liftIdlePause = (b: StepBuilder): void => {
  if (b.state.queue.length > 0) return;
  const wake = Object.values(b.state.wakes).find(({ kind }) => isUsageWake(kind));
  if (wake === undefined || wake.joins === null) return;
  if (b.state.runs[wake.joins]?.stopAsked == null) return;
  cancelUsageWakes(b, "the work it held was stopped");
  b.emit({ _tag: "UsagePauseLifted", reason: "the work it held was stopped" });
};

/** Whether `is` holds for a run or one it goes on with: the run it joins, and so on. */
const goesOnWith = (
  state: ConversationState,
  run: RunRecord,
  is: (run: RunRecord) => boolean,
): boolean => {
  for (let at: RunRecord | undefined = run; at !== undefined;) {
    if (is(at)) return true;
    at = at.joins === null ? undefined : state.runs[at.joins];
  }
  return false;
};

/** Whether a run is one of `ids` or carries the words of one. */
const isOf =
  (ids: ReadonlyArray<RunId>) =>
  (run: RunRecord): boolean =>
    ids.includes(run.id) || run.folded.some(({ runId }) => ids.includes(runId));

/** The run that went to work last, at work still or ended. */
export const lastAdmitted = (state: ConversationState): RunRecord | undefined =>
  Object.values(state.runs).reduce<RunRecord | undefined>(
    (latest, run) =>
      run.admittedAt !== null && run.admittedAt >= (latest?.admittedAt ?? 0) ? run : latest,
    undefined,
  );

const ordinalOf = (id: RunId): number => Number(id.slice(id.lastIndexOf("/") + 1));

/**
 * Whether `seen`, a turn the engine holds no more, ended long before `run` began. It drops only old
 * ended runs, so an ordinal it gave out is a run that ended. A run goes on only with an older one:
 * where one no older than the turn seen was dropped from what `run` goes on with, it can be that
 * turn, and the Stop is obeyed.
 */
const longOver = (state: ConversationState, seen: RunId, run: RunRecord): boolean => {
  const ordinal = ordinalOf(seen);
  return (
    ordinal < state.nextRunOrdinal &&
    deriveRunId(state.conversationId, ordinal) === seen &&
    !goesOnWith(
      state,
      run,
      ({ joins }) =>
        joins !== null && state.runs[joins] === undefined && ordinalOf(joins) >= ordinal,
    )
  );
};

/**
 * A Stop that lists the words its control drew (`drawn`) finds another's turn when the run at
 * work is not the one its person saw (`seen`), goes on with neither and carries none of those
 * words; with none at work, when such a run was the last one admitted, after `seen` ended.
 * A control draws another Mate's message and a brief as waiting too: those are no words of its person.
 */
const anothersTurn = (
  state: ConversationState,
  seen: RunId,
  drawn: ReadonlyArray<RunId>,
): boolean => {
  const active = state.activeRunId === null ? undefined : state.runs[state.activeRunId];
  const last = active ?? lastAdmitted(state);
  if (last === undefined || last.admittedAt === null) return false;
  const words = drawn.filter((id) => {
    const run = state.runs[id];
    return run === undefined || ownWords(run);
  });
  if (goesOnWith(state, last, isOf([seen, ...words]))) return false;
  if (state.runs[seen] === undefined) return longOver(state, seen, last);
  if (active !== undefined) return true;
  const runs = Object.values(state.runs);
  const over = Math.max(
    ...runs
      .filter((run) => goesOnWith(state, run, isOf([seen])))
      .map((run) => run.endedAt ?? Number.POSITIVE_INFINITY),
  );
  return last.admittedAt >= over;
};

/**
 * A Stop with no list is stale when the turn its person saw (`seen`, its first run) has ended and
 * the run it would stop, the one at work or else the last to go to work, is not one it would have
 * ended in time. In time it ends that turn, what goes on with it or carries its words, and the
 * person's own words waiting behind it; so once the turn ended, only words of `presser` are still
 * its to stop, and none after a Stop ended the turn, which took them back. Another person's turn,
 * another Mate's message, a brief or a wake that began since is not stopped by it. The turn seen
 * is theirs still where it is cut and to go on (`stop`).
 */
const staleStop = (state: ConversationState, seen: RunId, presser: Principal): boolean => {
  const latest =
    (state.activeRunId === null ? undefined : state.runs[state.activeRunId]) ?? lastAdmitted(state);
  if (latest === undefined || latest.admittedAt === null) return false;
  const ofTurn = (run: RunRecord) => goesOnWith(state, run, isOf([seen]));
  if (ofTurn(latest)) return false;
  const first = state.runs[seen];
  if (first === undefined) return longOver(state, seen, latest);
  const turn = Object.values(state.runs).filter(ofTurn);
  if (turn.some((run) => run.endedAt === null)) return false;
  const endedAt = Math.max(...turn.map((run) => run.endedAt ?? 0));
  // The words seen were taken back while this run was already at work: it is the turn on the screen.
  const wasAtWork =
    turn.every((run) => run.admittedAt === null) &&
    (latest.admittedAt < endedAt ||
      (latest.admittedAt === endedAt && latest.ordinal < first.ordinal));
  if (wasAtWork) return false;
  const stopped = turn.some((run) => run.admittedAt !== null && run.stopAsked !== null);
  return stopped || !wordsOf(latest, presser) || latest.queuedAt > endedAt;
};

const unansweredStop = (state: ConversationState, run: RunRecord) =>
  isLive(run) && state.session !== null && state.session.id === run.sessionId;
/** A shared Stop names its turn and takes no unseen waiting words with it. */
export const stopOffer = (state: ConversationState, expect: RunId) => {
  if (state.closing !== null) return;
  const cut = cutWork(state).some((run) => goesOnWith(state, run, isOf([expect])));
  if (anothersTurn(state, expect, [])) return cut ? "stop" : undefined;
  if (state.activeRunId === null) return cut || worksOn({ state }) ? "stop" : undefined;
  const run = state.runs[state.activeRunId];
  if (!run || run.state === "ended") return;
  if (!run.stopAsked) return "stop";
  if (!unansweredStop(state, run)) return;
  return "stop-again";
};

/**
 * `expect` is the turn the person saw and `drawn` the waiting words their control showed. A Stop
 * acts on what its screen showed: with a list it takes back exactly those words that still wait,
 * and the message it saw at work if that waits again, whether a turn runs or not, so a message
 * nobody saw is never lost by it. With none it takes back
 * all that waits behind the turn it stops, and nothing when no turn runs.
 */
export const stop = (
  b: StepBuilder,
  target: RunId | undefined,
  expect?: RunId,
  drawn?: ReadonlyArray<RunId>,
): void => {
  const takesBack = (run: RunRecord): boolean =>
    drawn === undefined
      ? b.state.activeRunId !== null
      : drawn.includes(run.id) || run.id === expect;
  const waiting = (target === undefined ? b.state.queue : []).flatMap((queued) => {
    const run = b.state.runs[queued];
    return run !== undefined && waitingWords(run) && takesBack(run) ? [run] : [];
  });
  if (target === undefined && expect !== undefined) {
    // The turn the person saw has ended and a later one runs: neither that turn nor its helpers
    // are theirs to stop, only the words their control drew.
    // The turn itself, where it is cut and to go on, is theirs still.
    if (
      drawn === undefined
        ? staleStop(b.state, expect, b.envelope.principal)
        : anothersTurn(b.state, expect, drawn)
    ) {
      const cut = cutWork(b.state).filter((run) => goesOnWith(b.state, run, isOf([expect])));
      const words = drawn === undefined ? [] : waiting;
      const first = cut[0] ?? words[0];
      if (first === undefined) throw new Rejected("run-ended", "The turn it would stop has ended.");
      for (const run of words) withdrawRun(b, run);
      if (cut.length > 0) return stopCut(b, cut);
      b.result = { ...b.result, runId: first.id };
      liftIdlePause(b);
      return admitNext(b);
    }
  }
  const held = cutWork(b.state).filter((run) => target === undefined || target === run.id);
  for (const run of waiting) withdrawRun(b, run);
  const id = target ?? b.state.activeRunId;
  if (id === null || held.some((run) => run.id === id))
    return stopCut(b, held, held[0] ?? waiting[0]);
  for (const run of held) askStop(b, run);
  liftIdlePause(b);
  const run = b.state.runs[id];
  if (run === undefined) throw new Rejected("unknown-run");
  if (run.state === "ended") throw new Rejected("run-ended");
  if (run.stopAsked !== null) {
    // A person stops the turn its crew was stopping: what it left unread is its author's now.
    const theirs = crewCarriesOn(b.state) && !crewAsks(b) && run.stopAsked.crew !== false;
    if (theirs) askStop(b, run);
    // A second Stop on a turn whose first was not confirmed closes its session.
    if (!unansweredStop(b.state, run) || b.state.closing !== null) {
      if (!theirs) throw new Rejected("stop-already-asked");
      b.result = { ...b.result, runId: run.id };
      return;
    }
    b.result = { ...b.result, runId: run.id };
    return closeSession(b, "stop");
  }
  b.result = { ...b.result, runId: run.id };
  if (!isLive(run) || run.sessionId === null) {
    askStop(b, run);
    endRun(b, b.run(run.id), { kind: "stopped", by: b.envelope.principal }, "stop-asked");
    liftIdlePause(b);
    admitNext(b);
    return;
  }
  // A message the watchdog found stuck on its way has no turn an interrupt could reach: the Stop
  // closes its session, which ends the run as stopped.
  const session = b.state.session;
  if (run.state === "sending" && run.unresponsiveSince !== null && session?.id === run.sessionId) {
    askStop(b, run);
    if (b.state.closing === null) closeSession(b, "stop");
    else armStop(b, b.run(run.id), true);
    return;
  }
  const effect = b.effect("provider.interrupt", run.id, 1, run.id, {
    runId: run.id,
    sessionId: run.sessionId,
    turn: run.turn,
    providerTurnId: run.providerTurnId,
    until: b.now + STOP_LIMIT_MS,
  });
  askStop(b, run, effect);
  // One Stop stops what the turn started too: its helpers and shells live in its session, which
  // closes with the Stop — beside the interrupt, never behind it — unless the driver's own Stop
  // closes it (Claude: a close racing its interrupt could kill a first turn it never saved).
  if (
    b.state.closing === null &&
    workLives(b.state) &&
    session !== null &&
    session.id === run.sessionId &&
    session.capabilities.stopClosesSession !== true
  ) {
    closeSession(b, "stop");
  } else armStop(b, b.run(run.id), b.state.closing !== null);
};

/**
 * Stops one piece of the agent's work and, after it, what it started in turn: a helper stopped alone
 * would leave its own helpers at work for nobody. Each is asked of the driver by itself; the run,
 * and every other piece, goes on. Each ends on the driver's own word, never on the asking.
 */
export const stopOneWork = (b: StepBuilder, target: ItemId): void => {
  const open = Object.values(b.state.items).flatMap((item) =>
    item.body.kind === "work"
      ? [{ id: item.id, runId: item.runId, by: item.by, ...item.body }]
      : [],
  );
  const asked = open.find((item) => item.id === target);
  if (asked === undefined) throw new Rejected("run-ended");
  if (asked.stoppable !== true)
    throw new Rejected("run-not-running", "Its agent cannot stop it alone.");
  const inFlight = new Set(
    Object.values(b.state.effects).flatMap((effect) =>
      effect.kind === "provider.stopWork" ? [effect.id.slice(0, effect.id.indexOf("/e/"))] : [],
    ),
  );
  if (inFlight.has(asked.id)) throw new Rejected("stop-already-asked");
  b.result = {
    ...b.result,
    itemId: asked.id,
    ...(asked.runId === null ? {} : { runId: asked.runId }),
  };
  const pieces = [asked];
  for (const piece of pieces) {
    pieces.push(
      ...open.filter(
        (item) =>
          item.by.kind === "helper" &&
          item.by.helperId === piece.work &&
          item.stoppable === true &&
          !inFlight.has(item.id),
      ),
    );
  }
  const n = b.state.headSeq + 1;
  for (const piece of pieces) {
    b.effect("provider.stopWork", piece.id, n, piece.runId, {
      sessionId: b.state.session?.id ?? null,
      work: piece.work,
    });
  }
};
