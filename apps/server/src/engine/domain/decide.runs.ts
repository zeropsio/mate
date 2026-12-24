/**
 * A run's path through the step: queued, admitted, dispatched, started, waiting, ended; its watchdog and the words a continuation says.
 *
 * @module engine/domain/decide.runs
 */
import {
  runId as deriveRunId,
  wakeId as deriveWakeId,
  type ItemActor,
  type ItemBody,
  type PersonAttachment,
  type Principal,
  type ProviderInteractionMode,
  type RotateSessionReason,
  type RequestId,
  type RunEnd,
  type RunEndSource,
  type RunId,
  type RunTrigger,
  type TurnHandle,
  isCardAsk,
  getProviderAttachmentLimitError,
  type RunDraft,
} from "@t3tools/contracts";
import { isSlashCommand } from "@t3tools/shared/userAsk";

import type { EventDraft } from "./command.ts";
import { closeLateSteers } from "./decide.sessions.ts";
import * as told from "./told.ts";
import {
  activeRun,
  attachmentsOf,
  crewCarriesOn,
  type ConversationState,
  type OpenItem,
  type RunRecord,
} from "./state.ts";
import {
  ENGINE,
  ENGINE_ACTOR,
  Rejected,
  type StepBuilder,
  paused,
  needsPrepare,
} from "./decide.step.ts";
import { forgetUndrawn } from "./decide.cards.ts";
import {
  withLostWorkNote,
  spendLostWorkNote,
  releaseLostWork,
  workLives,
} from "./decide.lostWork.ts";
import { chapterTask, tellTaskStarted } from "./decide.taskChange.ts";
import {
  agentOwes,
  armIdle,
  endTurnDue,
  cancelIdle,
  closeSession,
  endStaleTools,
  expectAgentTurn,
  holdForWriting,
  misfit,
  turnDueWakeId,
} from "./decide.sessions.ts";
import { answerCarried, reopenCarried, askAgainByMessage } from "./decide.carried.ts";

/** Silence after which the watchdog marks a run unresponsive. */
export const WATCHDOG_SILENCE_MS = 10 * 60_000;

/** What a continuation or a usage resume tells the agent. */
export const CONTINUE_TEXT = "Continue where you left off.";

/**
 * What a continuation after a restart tells the agent: where the person's view of its words stops.
 * Its own session may hold more than reached the person (Milo's story ran on to its end there,
 * the person had it to "…calling out orders for coal"), so it carries on from what they have.
 */
export const continueText = (run: Pick<RunRecord, "lastSaid">): string => {
  switch (run.lastSaid?.kind) {
    case "answer":
      return [
        "The server restarted while you were writing your answer. The person has it only up to these last words:",
        `"${run.lastSaid.tail}"`,
        "Carry on from exactly there; don't repeat what they already have.",
      ].join("\n\n");
    case "thinking":
      return "The server restarted while you were thinking, before you wrote anything more: nothing after that thinking reached the person. Continue where you left off and give your answer in full.";
    default:
      return CONTINUE_TEXT;
  }
};

/** A message cut mid-send (by `after`) goes again in its own words, marked so the agent knows. */
export const resentText = (text: string, after: string): string =>
  `(Sent again after ${after}; it may have reached you already.)\n\n${text}`;

/** What a run's end carries beyond its kind: its cost, its context, why it broke off. */
export type EndFacts = Pick<
  Extract<EventDraft, { readonly _tag: "RunEnded" }>,
  "costUsd" | "context" | "detail" | "refusal" | "credentialFingerprint"
>;

export const queueRun = (
  b: StepBuilder,
  input: {
    readonly trigger: (run: RunId) => RunTrigger;
    readonly joins: RunId | null;
    readonly principal: Principal;
    readonly maintenance: boolean;
    readonly text: string;
    readonly interactionMode?: ProviderInteractionMode;
    readonly locale?: string;
    readonly joinsLatest?: true;
    /** The Draft the wake that queues it names (`RunQueued.about`). */
    readonly about?: RunDraft;
  },
): RunId => {
  lapseUnread(b);
  const ordinal = b.state.nextRunOrdinal;
  const id = deriveRunId(b.state.conversationId, ordinal);
  b.emit({
    _tag: "RunQueued",
    runId: id,
    ordinal,
    trigger: input.trigger(id),
    joins: input.joins,
    principal: input.principal,
    maintenance: input.maintenance,
    text: input.text,
    ...(input.interactionMode === undefined || input.interactionMode === "default"
      ? {}
      : { interactionMode: input.interactionMode }),
    ...(input.locale === undefined ? {} : { locale: input.locale }),
    ...(input.joinsLatest === true ? { joinsLatest: true as const } : {}),
    ...(input.about === undefined ? {} : { about: input.about }),
  });
  b.result = { ...b.result, runId: id };
  return id;
};

/** A compaction requested at a turn's end, rather than a person's maintenance command. */
export const isAutoCompaction = (run: RunRecord): boolean =>
  run.trigger.kind === "wake" && run.trigger.cause === "compaction";

/**
 * A run is at work for the person: the active run, unless it is the engine's own compaction after
 * a turn that the agent has not taken up, which no card draws and which ends on its own.
 */
export const runAtWork = (state: ConversationState): boolean => {
  const run = activeRun(state);
  return run !== undefined && !(run.maintenance && isAutoCompaction(run));
};

/** What the agent, or a helper of its, does in a turn: words, thoughts, calls, work, asks. */
const AGENT_WORK: ReadonlySet<ItemBody["kind"]> = new Set([
  "note",
  "thought",
  "call",
  "work",
  "request",
]);

/**
 * The agent worked in the engine's own compaction: Claude takes a message steered into the turn
 * before after that turn's end, and a background job's notice, into the next turn it runs, which
 * is the `/compact` already sent. From its first word or call there the run is the Mate's turn,
 * drawn and working as one, never housekeeping hidden in the card it joins.
 */
export const takeUpCompaction = (
  b: StepBuilder,
  run: RunRecord,
  by: ItemActor,
  body: ItemBody,
): void => {
  if (!run.maintenance || !isAutoCompaction(run)) return;
  if ((by.kind !== "mate" && by.kind !== "helper") || !AGENT_WORK.has(body.kind)) return;
  b.emit({ _tag: "RunTakenUp", runId: run.id });
};

/**
 * Admits the oldest queued run when nothing is active, the conversation is not archived and no
 * usage limit or crew holds the queue; with nothing to admit, an open session starts its idle
 * time, and the agent's own turn on finished work still due is waited for (a wait already armed
 * keeps its time).
 */
export const admitNext = (b: StepBuilder): void => {
  if (b.state.activeRunId !== null) return;
  const held = paused(b) || b.state.heldBy !== null || b.state.archived;
  const head = held ? undefined : b.state.queue[0];
  if (head === undefined) {
    releaseLostWork(b);
    endStaleTools(b);
    if (b.state.wakes[turnDueWakeId(b)] === undefined) expectAgentTurn(b);
    return armIdle(b);
  }
  cancelIdle(b);
  const next = foldQueued(b, head);
  b.emit({ _tag: "RunAdmitted", runId: next });
  dispatch(b, b.run(next));
};

/**
 * The person's messages queued in a row at the head of the queue go as one turn: the agent reads
 * "also…" and "and actually…" before it answers, never answering the first without the rest. Each
 * run but the last ends folded into the last, whose turn carries their words and files in order;
 * the run admitted is that last one. A message that is no person's plain words (a task's brief, a
 * crew's or another Mate's message, a page's, a command), one in another mode or by another
 * person, one already asked for, one carrying an answer, or files past what one send takes ends
 * the row: it keeps a run of its own.
 */
const foldQueued = (b: StepBuilder, head: RunId): RunId => {
  const row: Array<RunRecord> = [];
  for (const id of b.state.queue) {
    const run = b.state.runs[id];
    if (run === undefined || !foldable(b.state, run)) break;
    const first = row[0];
    if (first !== undefined && !sameTurn(first, run)) break;
    if (getProviderAttachmentLimitError([...row.flatMap(filesOf), ...filesOf(run)]) !== undefined)
      break;
    row.push(run);
  }
  const last = row.at(-1);
  if (last === undefined || last.id === head) return head;
  for (const run of row.slice(0, -1)) {
    b.emit({
      _tag: "RunEnded",
      runId: run.id,
      end: { kind: "folded", into: last.id },
      source: "inferred-from-effect",
    });
  }
  return last.id;
};

/** A person's own words waiting for a turn of their own, untouched by any send or answer. */
const foldable = (state: ConversationState, run: RunRecord): boolean => {
  return (
    run.trigger.kind === "person" &&
    run.principal.kind === "person" &&
    run.joins === null &&
    !run.maintenance &&
    run.prepareAsks === 0 &&
    run.sendAttempts === 0 &&
    run.folded.length === 0 &&
    state.answering[run.id] === undefined &&
    !isSlashCommand(run.text) &&
    run.personBody?.from.kind === "person"
  );
};

const sameTurn = (first: RunRecord, run: RunRecord): boolean =>
  first.interactionMode === run.interactionMode &&
  first.principal.kind === "person" &&
  run.principal.kind === "person" &&
  first.principal.subject === run.principal.subject;

/** Pictures and files: what a send carries of a message's attachments. */
const isSent = (
  attachment: PersonAttachment,
): attachment is Extract<PersonAttachment, { readonly type: "image" | "file" }> =>
  attachment.type === "image" || attachment.type === "file";

/** The files a send carries of a run's own message. */
const filesOf = (run: RunRecord) => (run.personBody?.attachments ?? []).filter(isSent);

/**
 * Every run is admitted for its principal (D6) on the agent's current instance before the agent
 * starts work: the send waits. Each ask is a new effect (`n`): an id already asked is dropped.
 */
const askAdmission = (b: StepBuilder, run: RunRecord): void => {
  b.effect("run.prepare", run.id, run.prepareAsks + 1, run.id, {
    runId: run.id,
    instanceId: b.state.agent?.instanceId ?? null,
    principal: run.principal,
    trigger: run.trigger,
    ...(told.hearsWhere(run) ? { where: whereAsk(b.state) } : {}),
  });
};

/** What a run's where read is asked with: the conversation's leases. */
const whereAsk = (state: ConversationState) => ({
  leases: state.leases.map(({ lease }) => lease.alias),
});

/** The model selection a send carries, so a session applies the options it takes per turn. */
const selectionOf = (state: ConversationState) =>
  state.agent === null || state.model === null
    ? null
    : {
        instanceId: state.agent.instanceId,
        model: state.model,
        ...(state.agent.options === undefined ? {} : { options: state.agent.options }),
      };

/**
 * Sends an admitted run on a fitting session, or asks for one; a session just opened for this run
 * fits. One that does not fit is closed first and the next one resumes it (a model switch or a
 * setting rotates it), or opens as the crew's rotation says — between runs, never under a running
 * turn. A run that needs a new session
 * for a setting while the agent's background work lives in this one waits — never ending that
 * work — until the work ends or the setting changes back (a message sent meanwhile is refused in
 * V1's words). A run whose admission has not settled, or a session closing, waits. A run is sent
 * only on the instance its settled admission was asked for; for any other it is asked again.
 */
export const dispatch = (b: StepBuilder, run: RunRecord, justOpened = false): void => {
  if (isAutoCompaction(run)) {
    const session = b.state.session;
    const joined = run.joins === null ? undefined : b.state.runs[run.joins];
    if (
      b.state.archived ||
      session === null ||
      b.state.closing !== null ||
      session.id !== joined?.sessionId ||
      (misfit(b.state, session) ?? "tools") !== "tools"
    ) {
      endRun(b, run, { kind: "stopped", by: ENGINE }, "inferred-from-effect");
      return admitNext(b);
    }
  }
  if (needsPrepare(run)) {
    if (run.prepare === "asked") return;
    if (run.prepare === "none" || run.preparedFor !== (b.state.agent?.instanceId ?? null)) {
      return askAdmission(b, run);
    }
  }
  if (b.state.closing !== null) return;
  if (opening(b.state, run.id)) return;
  // Every task of an automated Mate's one conversation is worked there: a task's run never goes on
  // with another task's work in mind (a review of an earlier change, say), so it starts afresh.
  const task = run.principal.kind === "task" ? run.principal.taskId : null;
  const held = b.state.sessionTask ?? null;
  if (task !== null && held !== null && held !== task) rotate(b, "task", true, null);
  const session = b.state.session;
  const lacks = session === null || justOpened ? null : misfit(b.state, session);
  if (lacks === "settings" && workLives(b.state)) return;
  // Old tools never end the agent's background work: the run goes on the session holding it. A
  // compaction needs no tools: it compacts the session it was judged on, which closes after it.
  const closeFor =
    lacks === "tools" && (agentOwes(b.state) || isAutoCompaction(run)) ? null : lacks;
  if (closeFor !== null) return closeSession(b, closeFor);
  if (session !== null) {
    const selection = selectionOf(b.state);
    const said = withLostWorkNote(b, run);
    const words = run.resentAfter === undefined ? said : resentText(said, run.resentAfter);
    const refused = told.refusedWith(words, run);
    const text = withBrief(b, run, told.whereWith(refused, run, chapterTask(b.state, run)));
    const effect = b.effect("provider.send", run.id, run.sendAttempts + 1, run.id, {
      runId: run.id,
      sessionId: session.id,
      turn: run.id,
      text,
      attachments: attachmentsOf(run).filter(isSent),
      ...(selection === null ? {} : { modelSelection: selection }),
      ...(run.interactionMode === "default" ? {} : { interactionMode: run.interactionMode }),
      // Which HQ Mate message the turn serves, for zcp to chain the agent's asks to other Mates,
      // and whether it answers that Mate's ask (an answer's or a notice's turn answers nobody).
      ...(run.principal.kind === "mate" ? { serving: run.principal.messageId } : {}),
      ...(run.principal.kind === "mate" &&
      run.personBody?.from.kind === "mate" &&
      run.personBody.from.message.kind === "ask"
        ? { servingAsk: true }
        : {}),
    });
    b.emit({ _tag: "RunSending", runId: run.id, sessionId: session.id, effectId: effect });
    // A message whose turn never comes is as silent as a turn that says nothing.
    armWatchdog(b, b.run(run.id), b.now);
    return;
  }
  b.effect("session.open", run.id, run.sessionOpenAttempts + 1, run.id, {
    runId: run.id,
    ...openWith(b.state),
  });
};

/** A session on its way: this run's own, or the one opened while the person wrote. */
const opening = (state: ConversationState, run: RunId | null): boolean =>
  Object.values(state.effects).some(
    (effect) => effect.kind === "session.open" && (effect.runId === run || effect.runId === null),
  );

/** What a session opens with, as the conversation stands. */
const openWith = (state: ConversationState) => {
  // Read loosely: a record from before the rotation was kept carries none.
  const rotation = state.rotation ?? null;
  return {
    instanceId: state.agent?.instanceId ?? null,
    driver: state.agent?.driver ?? null,
    model: state.model,
    options: state.agent?.options ?? null,
    ...(state.runtimeMode === null ? {} : { runtimeMode: state.runtimeMode }),
    // A fresh rotation resumes nothing: its session starts on a thread of its own.
    resume: rotation?.fresh === true ? null : state.lastNativeRef,
    rotateFrom: state.rotatingFrom,
    generation: state.threadGeneration,
    ...(rotation === null ? {} : { fresh: rotation.fresh, seed: rotation.seed }),
    // Another agent took the conversation over: its session reads the record into a brief.
    ...(state.brief === "due" ? { brief: true } : {}),
  };
};

/**
 * The person writes to a conversation whose session has closed (a pause, a restart): the next one
 * starts now, under no run, so their message does not wait for the agent's process. Only one that
 * resumes as the conversation stands; everything else opens with its run. A session still open is
 * kept from closing under the message being written.
 */
export const prepareSession = (b: StepBuilder): void => {
  const state = b.state;
  if (state.activeRunId !== null || state.closing !== null) return;
  if (state.session !== null) return holdForWriting(b, state.session.id);
  if (state.agent === null || state.lastNativeRef === null) return;
  if (state.archived || state.heldBy !== null || paused(b) || crewCarriesOn(state)) return;
  if ((state.rotation ?? null) !== null || state.brief === "due") return;
  if (state.queue.length > 0 || opening(state, null)) return;
  b.effect("session.open", state.conversationId, state.headSeq, null, {
    runId: null,
    principal: b.envelope.principal,
    ...openWith(state),
  });
};

/**
 * The brief goes before a run's message until a run starts with it (`BriefGiven`): a send cut or
 * refused goes again with it. A maintenance run carries none, as with the lost-work note.
 */
const withBrief = (b: StepBuilder, run: RunRecord, text: string): string => {
  const brief = b.state.brief ?? null;
  if (brief === null || brief === "due" || run.maintenance) return text;
  return `${brief.text}\n\n${text}`;
};

/** A new session; its line is the person's who asked for it (`by`), else the engine's. */
export const rotate = (
  b: StepBuilder,
  reason: RotateSessionReason,
  fresh: boolean,
  seed: string | null,
  by: ItemActor = ENGINE_ACTOR,
): void => {
  b.emit({ _tag: "SessionRotated", reason, fresh, seed });
  recordLoose(b, { kind: "marker", marker: { kind: "session-rotated", reason } }, by);
  if (seed !== null) recordLoose(b, { kind: "context", notes: [seed] });
};

/** An item of the conversation's own, under no run, closed as it opens. */
export const recordLoose = (b: StepBuilder, body: ItemBody, by: ItemActor = ENGINE_ACTOR): void => {
  b.recordClosedItem(body, null, by);
};

/** The admitted run sends now, if nothing holds it any more. */
export const redispatch = (b: StepBuilder): void => {
  const run = activeRun(b.state);
  if (run?.state === "admitted") dispatch(b, run);
};

type Delivery = "delivered" | "steered" | "refused" | "unknown";

const personBody = (run: RunRecord, delivery: Delivery, at: number): ItemBody | null =>
  run.personBody === null ? null : { ...run.personBody, delivery: { state: delivery, at } };

/** A run's message reads as its delivery says, and so does each message folded into its turn. */
export const updatePerson = (b: StepBuilder, run: RunRecord, delivery: Delivery) => {
  const body = personBody(run, delivery, b.now);
  if (body === null || run.trigger.kind !== "person") return;
  b.emit({ _tag: "ItemUpdated", runId: run.id, itemId: run.trigger.itemId, body });
  for (const message of run.folded) {
    b.emit({
      _tag: "ItemUpdated",
      runId: message.runId,
      itemId: message.itemId,
      body: { ...message.body, delivery: { state: delivery, at: b.now } },
    });
  }
};

/**
 * Ends a run: its open items close (background work runs on and closes itself), its requests lapse, its watchdog is cancelled, and its
 * message never stays queued — refused when it never went out, or `unsent` (refused, or unknown
 * for a send that may have arrived) when it ends while sending.
 */
export const endRun = (
  b: StepBuilder,
  run: RunRecord,
  end: RunEnd,
  source: RunEndSource,
  unsent: "refused" | "unknown" = "unknown",
  facts: EndFacts = {},
): void => {
  closeLateSteers(b, run.id);
  for (const item of Object.values(b.state.items)) {
    if (item.runId !== run.id || item.body.kind === "work") continue;
    // One steered in as the turn ended by itself: its agent takes it into its next turn and says
    // so then, so it stays open for that word (`closeLateSteers` bounds it).
    if (end.kind === "completed" && unreadSteer(item) && reportsPickup(b.state)) continue;
    // A message the person steered in and stopped before the agent took it: the Stop cancelled
    // it (Claude reports pickup, so the engine knows), and it stays open, unread, until they take
    // it back or the next run is queued (b80 R3).
    if (
      end.kind === "stopped" &&
      item.body.kind === "person" &&
      unreadSteer(item) &&
      reportsPickup(b.state)
    ) {
      b.emit({
        _tag: "ItemUpdated",
        runId: run.id,
        itemId: item.id,
        body: { ...item.body, delivery: { ...item.body.delivery, unread: "waits" } },
      });
      continue;
    }
    b.emit({
      _tag: "ItemClosed",
      runId: run.id,
      itemId: item.id,
      body: settledBody(item.body, end),
    });
  }
  for (const request of Object.values(b.state.requests)) {
    // A question asked by message outlives its turn: the person answers it with a message. An
    // ask on a card outlives it too: the person answers it there. A helper's ask
    // outlives it while its helper waits on the answer.
    if (
      request.runId !== run.id ||
      request.dismissible === true ||
      request.byHelper === true ||
      isCardAsk(request.kind)
    )
      continue;
    b.emit({ _tag: "RequestClosed", runId: run.id, requestId: request.id, state: "lapsed" });
    askAgainByMessage(b, run, request, end);
  }
  const carried = answerCarried(b, run);
  // A message a restart cut mid-flight goes again, marked, by the run continuing it (rule: a cut
  // send is reconciled, never re-sent blindly): its answer waits for that run's evidence.
  const resent =
    end.kind === "cut-by-restart" && end.notContinued === undefined && run.state === "sending";
  if (carried !== undefined && !resent) {
    reopenCarried(b, carried, `The answer's message did not reach the agent (${end.kind}).`);
  }
  cancelWatchdog(b, run, "run ended");
  if (run.personBody?.delivery.state === "queued") {
    updatePerson(b, run, run.state === "sending" ? unsent : "refused");
  }
  if (end.kind === "stopped" || run.stopAsked !== null)
    forgetUndrawn(b, "the person stopped its run");
  b.emit({ _tag: "RunEnded", runId: run.id, end, source, ...facts });
};

/**
 * A message that goes again on a new session: back to the head of the queue. One the person asked
 * to stop ends stopped instead: a resend never undoes a Stop. One sent again after a cut that may
 * have let it reach the agent (`resentAfter`) reads so; any other never reached it.
 */
export const sendAgain = (
  b: StepBuilder,
  run: RunRecord,
  why: { readonly reason: string; readonly resentAfter?: string },
): void => {
  if (run.stopAsked !== null) {
    const unsent = why.resentAfter === undefined ? "refused" : "unknown";
    endRun(b, run, { kind: "stopped", by: run.stopAsked.by }, "stop-asked", unsent);
    return;
  }
  b.emit({ _tag: "RunRequeued", runId: run.id, ...why });
};

/** A person's message steered into a turn whose agent never took it. */
const unreadSteer = (item: OpenItem): boolean =>
  item.by.kind === "person" &&
  item.body.kind === "person" &&
  item.body.delivery.state === "steered" &&
  item.body.delivery.takenAt === undefined &&
  item.body.delivery.unread === undefined &&
  item.body.movedTo === undefined;

/**
 * The agent's driver reports when its model takes a steered message and its Stop cancels the rest
 * (`steerTaken`, Claude): only then does "not taken" mean "not read". Another agent's steer may
 * sit in its session already.
 */
const reportsPickup = (state: ConversationState): boolean =>
  state.session?.capabilities.steerTaken === true;

/**
 * The messages a Stop left unread lapse as the next run is queued: they stay unread, and are no
 * longer taken back. So at most one stopped run's messages wait at a time.
 */
const lapseUnread = (b: StepBuilder): void => {
  for (const item of Object.values(b.state.items)) {
    if (item.body.kind !== "person" || item.body.delivery.unread !== "waits") continue;
    b.emit({
      _tag: "ItemClosed",
      runId: item.runId,
      itemId: item.id,
      body: { ...item.body, delivery: { ...item.body.delivery, unread: "lapsed" } },
    });
  }
};

export const settledBody = (body: ItemBody, end: RunEnd): ItemBody => {
  switch (body.kind) {
    case "call":
      // Only a call still running is settled by its run's end: one that came back keeps how it
      // came back (a helper's, after the turn that started its helper ended).
      return body.state !== "running"
        ? body
        : { ...body, state: end.kind === "stopped" ? "stopped" : "unreturned" };
    case "note":
    case "thought":
      return { ...body, streaming: false };
    default:
      return body;
  }
};

export const armWatchdog = (b: StepBuilder, run: RunRecord, from: number): void => {
  b.emit({
    _tag: "WakeArmed",
    wakeId: deriveWakeId(b.state.conversationId, "watchdog", run.id),
    kind: "watchdog",
    dueAt: from + WATCHDOG_SILENCE_MS,
    cron: null,
    principal: ENGINE,
    joins: run.id,
    text: null,
  });
};

const cancelWatchdog = (b: StepBuilder, run: RunRecord, reason: string): void => {
  const watchdog = deriveWakeId(b.state.conversationId, "watchdog", run.id);
  if (b.state.wakes[watchdog] !== undefined) {
    b.emit({ _tag: "WakeCancelled", wakeId: watchdog, reason });
  }
};

/** A running run waits on a person: the watchdog stops, the person is the slow one. */
export const markWaiting = (b: StepBuilder, run: RunRecord, request: RequestId): void => {
  b.emit({ _tag: "RunWaiting", runId: run.id, requestId: request });
  cancelWatchdog(b, run, "waiting on a person");
};

/** A waiting run runs again: its mark clears and the watchdog watches it again. */
export const markResumed = (b: StepBuilder, run: RunRecord): void => {
  b.emit({ _tag: "RunResumed", runId: run.id });
  armWatchdog(b, b.run(run.id), b.now);
};

/**
 * A run spoke again: its mark clears and, while it runs or its message is on its way, the watchdog
 * watches it again.
 */
export const markResponsive = (b: StepBuilder, run: RunRecord): void => {
  b.emit({ _tag: "RunResponsive", runId: run.id });
  const live = b.run(run.id);
  if (live.state === "running" || live.state === "sending") armWatchdog(b, live, b.now);
};

export const markStarted = (
  b: StepBuilder,
  run: RunRecord,
  providerTurnId: string | null,
  turn: TurnHandle | null = run.turn,
  delivery: "delivered" | "steered" = "delivered",
  own = false,
): void => {
  b.emit({
    _tag: "RunStarted",
    runId: run.id,
    providerTurnId,
    turn,
    ...(own ? { own: true as const } : {}),
  });
  // The turn of a message the watchdog found stuck came after all.
  if (run.unresponsiveSince !== null) b.emit({ _tag: "RunResponsive", runId: run.id });
  endTurnDue(b);
  spendLostWorkNote(b, run);
  const brief = b.state.brief ?? null;
  // A message steered into a turn, or a turn the agent opened itself, carried no brief.
  if (
    brief !== null &&
    brief !== "due" &&
    delivery === "delivered" &&
    !run.maintenance &&
    needsPrepare(run)
  ) {
    b.emit({ _tag: "BriefGiven", runId: run.id });
  }
  updatePerson(b, run, delivery);
  tellTaskStarted(b, run);
  armWatchdog(b, b.run(run.id), b.now);
  // The message carrying an answer reached the agent: that is the answer's evidence.
  const carried = answerCarried(b, run);
  if (carried !== undefined) {
    b.emit({
      _tag: "RequestClosed",
      runId: carried.runId,
      requestId: carried.id,
      state: "answered",
    });
  }
};

/**
 * Every run's principal is a person or the principal a wake names (wakes run as the Mate's
 * signer): the engine may write items and markers, never be the one a run acts for.
 */
export const actsForSomeone = (b: StepBuilder): void => {
  if (b.envelope.principal.kind === "engine") {
    throw new Rejected("invalid-principal", "the engine is never a run's principal");
  }
};
