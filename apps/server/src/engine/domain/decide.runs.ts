/**
 * A run's path through the step: queued, admitted, dispatched, started, waiting, ended; its watchdog and the words a continuation says.
 *
 * @module engine/domain/decide.runs
 */
import {
  wakeId as deriveWakeId,
  type ItemActor,
  type ItemBody,
  type PersonAttachment,
  type Principal,
  type RotateSessionReason,
  type RequestId,
  type RunEnd,
  type RunEndCrew,
  type RunEndDetail,
  type RunEndSource,
  type RunId,
  type TurnHandle,
  getProviderAttachmentLimitError,
} from "@t3tools/contracts";
import { isSlashCommand } from "@t3tools/shared/userAsk";

import type { EventDraft } from "./command.ts";
import * as told from "./told.ts";
import {
  activeRun,
  crewCarriesOn,
  type ConversationState,
  type OpenItem,
  ownFilesOf,
  ownWords,
  type PersonBody,
  type RunRecord,
  helperStillCalls,
  modeFor,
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
import { withLostWorkNote, spendLostWorkNote, releaseLostWork } from "./decide.lostWork.ts";
import { afterSignIn, loginBrief, sentLogin } from "./loginBrief.ts";
import { chapterTask, tellTaskStarted } from "./decide.taskChange.ts";
import {
  agentOwes,
  armIdle,
  endsLiveWork,
  endTurnDue,
  cancelIdle,
  closeSession,
  sessionClosed,
  STOP_GRACE_MS,
  stopWakeId,
  endStaleTools,
  expectAgentTurn,
  holdForWriting,
  misfit,
  turnDueWakeId,
} from "./decide.sessions.ts";
import { answerCarried, reopenCarried, endRunRequests, SESSION_ENDS } from "./decide.carried.ts";
import {
  moveOutOfTurn,
  nextQueued,
  refusalsFor,
  reportsPickup,
  sayAgain,
  settleLateSteers,
  steerOnItsWay,
  unheardSteer,
  unreadSteer,
  waitsInTurn,
  wordsOf,
} from "./decide.queue.ts";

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

/** What a run's end carries beyond its kind: its cost, its context, why it broke off. */
export type EndFacts = Pick<
  Extract<EventDraft, { readonly _tag: "RunEnded" }>,
  "costUsd" | "context" | "detail" | "refusal" | "credentialFingerprint"
>;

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
 * Admits the next queued run (`nextQueued`) when nothing is active, the conversation is not
 * archived and no usage limit or crew holds the queue; with nothing to admit, an open session starts its idle
 * time, and the agent's own turn on finished work still due is waited for (a wait already armed
 * keeps its time).
 */
export const admissible = (b: Pick<StepBuilder, "state">) => {
  const held = paused(b.state) || b.state.heldBy !== null || b.state.archived;
  return held ? undefined : nextQueued(b.state);
};
export const admitNext = (b: StepBuilder): void => {
  if (b.state.activeRunId !== null) return;
  const head = admissible(b);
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
 * The person's messages queued in a row from the next run on go as one turn: the agent reads
 * "also…" and "and actually…" before it answers, never answering the first without the rest. Each
 * run but the last ends folded into the last, whose turn carries their words and files in order;
 * the run admitted is that last one. A message that is no person's plain words (a task's brief, a
 * crew's or another Mate's message, a page's, a command), one in another mode or by another
 * person, one already asked for, one carrying an answer, or files past what one send takes ends
 * the row: it keeps a run of its own.
 */
const foldQueued = (b: StepBuilder, head: RunId): RunId => {
  const row = sameTurnRow(b.state, b.state.queue.slice(b.state.queue.indexOf(head)));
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

/** The runs from the front of `queued` on that go as one turn; none where the first goes alone. */
export const sameTurnRow = (
  state: ConversationState,
  queued: ReadonlyArray<RunId>,
): ReadonlyArray<RunRecord> => {
  const row: Array<RunRecord> = [];
  for (const id of queued) {
    const run = state.runs[id];
    if (run === undefined || !foldable(state, run)) break;
    const first = row[0];
    if (first !== undefined && !sameTurn(first, run)) break;
    if (getProviderAttachmentLimitError([...row.flatMap(filesOf), ...filesOf(run)]) !== undefined)
      break;
    row.push(run);
  }
  return row;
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
  first.askedBy === run.askedBy &&
  first.interactionMode === run.interactionMode &&
  first.modeAtMost === run.modeAtMost &&
  first.principal.kind === "person" &&
  run.principal.kind === "person" &&
  first.principal.subject === run.principal.subject;

/** Pictures and files: what a send carries of a message's attachments. */
const isSent = (
  attachment: PersonAttachment,
): attachment is Extract<PersonAttachment, { readonly type: "image" | "file" }> =>
  attachment.type === "image" || attachment.type === "file";

/** The files a send carries of a run's own message. */
const filesOf = (run: RunRecord) => ownFilesOf(run).filter(isSent);

/**
 * Every run is admitted for its principal (D6) on the agent's current instance before the agent
 * starts work: the send waits. Each ask is a new effect (`n`): an id already asked is dropped.
 */
export const askAdmission = (
  b: StepBuilder,
  run: RunRecord,
  brief?: ReturnType<typeof sentLogin>,
): void => {
  b.effect("run.prepare", run.id, run.prepareAsks + 1, run.id, {
    runId: run.id,
    instanceId: b.state.agent?.instanceId ?? null,
    principal: run.principal,
    trigger: run.trigger,
    ...(brief === undefined ? {} : { briefLogin: brief.loginId }),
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
 * Sends an admitted run on a fitting session, or asks for one. A session just opened is judged too:
 * what the person changed while it opened counts. One that does not fit is closed first and the next one resumes it (a model switch or a
 * setting rotates it), or opens as the crew's rotation says — between runs, never under a running
 * turn. A run that needs a new session
 * for a setting while the agent's background work lives in this one waits — never ending that
 * work — until the work ends or the setting changes back (a message sent meanwhile is refused in
 * V1's words). A run whose admission has not settled, or a session closing, waits. A run is sent
 * only on the instance its settled admission was asked for; for any other it is asked again.
 * `kept`: the session was just asked to close and kept for the work in it, so old tools do not
 * ask it to close again.
 */
export const dispatch = (b: StepBuilder, run: RunRecord, kept = false): void => {
  const automatic = afterSignIn(run);
  const brief = !automatic
    ? undefined
    : run.sendAttempts > 0
      ? sentLogin(b.state, run.joins)
      : loginBrief(b.state, run.joins, b.now, run);
  if (automatic && brief === undefined) {
    endRun(b, run, { kind: "stopped", by: ENGINE }, "inferred-from-effect");
    return admitNext(b);
  }
  if (isAutoCompaction(run)) {
    const session = b.state.session;
    const joined = run.joins === null ? undefined : b.state.runs[run.joins];
    if (
      b.state.archived ||
      session === null ||
      b.state.closing !== null ||
      session.id !== joined?.sessionId ||
      (misfit(b.state, session, run) ?? "tools") !== "tools"
    ) {
      endRun(b, run, { kind: "stopped", by: ENGINE }, "inferred-from-effect");
      return admitNext(b);
    }
  }
  if (needsPrepare(run)) {
    if (run.prepare === "asked") return;
    if (run.prepare === "none" || run.preparedFor !== (b.state.agent?.instanceId ?? null)) {
      return askAdmission(b, run, brief);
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
  const lacks = session === null ? null : misfit(b.state, session, run);
  if (endsLiveWork(b.state, lacks)) return;
  // Old tools never end the agent's background work: the run goes on the session holding it. A
  // compaction needs no tools: it compacts the session it was judged on, which closes after it.
  const closeFor =
    lacks === "tools" && (kept || agentOwes(b.state) || isAutoCompaction(run)) ? null : lacks;
  if (closeFor !== null) return closeSession(b, closeFor);
  if (session !== null) {
    const selection = selectionOf(b.state);
    const { text: own, files } = wordsOf(b.state, run);
    const refused = told.refusedWith(withLostWorkNote(b, run, own), {
      ...run,
      refused: refusalsFor(b.state, run),
    });
    const text = withBrief(b, run, told.whereWith(refused, run, chapterTask(b.state, run)));
    const effect = b.effect("provider.send", run.id, run.sendAttempts + 1, run.id, {
      runId: run.id,
      sessionId: session.id,
      turn: run.id,
      text,
      attachments: files.filter(isSent),
      ...(b.state.recovery && told.hearsWhere(run)
        ? {
            recovery: b.state.recovery,
            summary: b.state.brief && b.state.brief !== "due" ? b.state.brief.text : "",
          }
        : {}),
      ...(selection === null ? {} : { modelSelection: selection }),
      ...(run.interactionMode === "default" ? {} : { interactionMode: run.interactionMode }),
      // Whose words the turn answers: the designs tell a person what of hers a turn she did not ask
      // for wrote anew.
      principal: run.principal,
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
    // Whose login it was admitted on: the open starts on no other's.
    principal: run.principal,
    trigger: run.trigger,
    ...openWith(b.state, run),
  });
};

/**
 * A session on its way: this run's own, the one opened while the person wrote, or one whose run
 * ended before it came (a message taken back): the next run takes it.
 */
export const opening = (state: ConversationState, run: RunId | null): boolean =>
  Object.values(state.effects).some(
    (effect) =>
      effect.kind === "session.open" &&
      (effect.runId === run || !waitsForItsSession(state, effect.runId)),
  );

/** Whether the run a session was opened for still waits for it. One opened while a person wrote has none. */
const waitsForItsSession = (state: ConversationState, run: RunId | null): boolean => {
  const owner = run === null ? undefined : state.runs[run];
  return owner !== undefined && owner.state !== "ended";
};

/** What a session opens with, as the conversation stands, for `run` in the mode it may have. */
const openWith = (state: ConversationState, run?: RunRecord) => {
  const mode = modeFor(state, run);
  // Read loosely: a record from before the rotation was kept carries none.
  const rotation = state.rotation ?? null;
  return {
    instanceId: state.agent?.instanceId ?? null,
    driver: state.agent?.driver ?? null,
    model: state.model,
    options: state.agent?.options ?? null,
    ...(mode === null ? {} : { runtimeMode: mode }),
    // A fresh rotation resumes nothing: its session starts on a thread of its own.
    resume: rotation?.fresh === true ? null : state.lastNativeRef,
    rotateFrom: state.rotatingFrom,
    generation: state.threadGeneration,
    ...(rotation === null ? {} : { fresh: rotation.fresh, seed: rotation.seed }),
    // Another agent took the conversation over: its session reads the record into a brief.
    ...(state.brief === "due" ? { brief: true } : {}),
    ...(state.recovery ? { recovery: state.recovery } : {}),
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
  if (state.archived || state.heldBy !== null || paused(state) || crewCarriesOn(state)) return;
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
 * refused goes again with it. A slash command and maintenance carry none (`hearsWhere`).
 */
const withBrief = (b: StepBuilder, run: RunRecord, text: string): string => {
  const brief = b.state.brief ?? null;
  if (brief === null || brief === "due" || !told.hearsWhere(run)) return text;
  if (b.state.recovery) return text;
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

/** Where words no agent had go as their run ends: back to their author, or to a crewmate's crew. */
export type WordsGo = NonNullable<PersonBody["back"]> | "crew";

type Delivery = "queued" | "delivered" | "steered" | "refused" | "unknown";

/** A run's message reads as its delivery says, and so does each message folded into its turn. */
export const updatePerson = (
  b: StepBuilder,
  run: RunRecord,
  delivery: Delivery | "in-turn",
  /** Why it was not delivered, where that is known. */
  why?: string,
  /** Whose they are now: its author's again, or its crew's. A crew keeps what it took. */
  goes?: WordsGo,
) => {
  if (run.personBody === null || run.trigger.kind !== "person") return;
  const crews = goes === "crew" || (run.state === "ended" && run.personBody.delivery.crew === true);
  const said =
    delivery === "in-turn"
      ? { state: "queued" as const, at: null, inTurn: true as const }
      : {
          state: delivery,
          at: delivery === "queued" ? null : b.now,
          ...(why === undefined ? {} : { why }),
          ...(crews ? { crew: true as const } : {}),
        };
  const cameBack = goes === undefined || goes === "crew" || crews ? {} : { back: goes };
  b.emit({
    _tag: "ItemUpdated",
    runId: run.id,
    itemId: run.trigger.itemId,
    body: { ...run.personBody, delivery: said, ...cameBack },
  });
  for (const message of run.folded) {
    b.emit({
      _tag: "ItemUpdated",
      runId: message.runId,
      itemId: message.itemId,
      body: { ...message.body, delivery: said, ...cameBack },
    });
  }
};

/**
 * What becomes of the messages a crewmate's run leaves as it ends, for its crew and for their author:
 * the one place that says it (`RunEnded`'s `crew`). A person's own Stop gives their words back; the
 * crew sends again what its own Stop, a limit, a restart or a session that could not be resumed left
 * unread, and what was sent into a turn that broke off. A message refused before its turn began is
 * its author's. One waiting in the agent's own turn was never read, though that turn began.
 */
const forCrew = (
  state: ConversationState,
  run: RunRecord,
  end: RunEnd,
  detail?: RunEndDetail,
): RunEndCrew | undefined =>
  crewCarriesOn(state)
    ? leftToCrew(run, run.startedAt !== null && !waitsInTurn(run), end, detail)
    : undefined;

export const leftToCrew = (
  run: Pick<RunRecord, "startedAt" | "stopAsked">,
  read: boolean,
  end: RunEnd,
  detail?: RunEndDetail,
): RunEndCrew => {
  if (run.stopAsked?.crew === false) return { read, takes: "along" };
  // The plan refused the turn itself, begun or not.
  if (end.kind === "usage-limit" || detail === "resume-failed")
    return { read: false, takes: "words" };
  if (run.stopAsked !== null || end.kind === "stopped" || end.kind === "cut-by-restart")
    return { read, takes: "words" };
  if (end.kind === "completed" || end.kind === "folded") return { read: true, takes: "nothing" };
  return run.startedAt === null ? { read, takes: "along" } : { read: true, takes: "words" };
};

/**
 * Whose the words are as their run ends, or is refused in the agent's own turn, before any agent
 * had them: while it waited, was let in, or on its way and proven not to have arrived. A press that
 * goes on with a run (Try again) says nothing of its own: the message it went on with stays back.
 */
export const wordsGo = (
  state: ConversationState,
  run: RunRecord,
  end: RunEnd,
  at: number,
  detail?: RunEndDetail,
): WordsGo | undefined => {
  const crew = forCrew(state, run, end, detail);
  if (crew?.takes === "words" && !crew.read) return "crew";
  // In the agent's own turn its run began, and its words are still here (`waitsInTurn`).
  if (!ownWords(run) || run.joins !== null || (!waitsInTurn(run) && run.startedAt !== null))
    return undefined;
  if (end.kind === "failed") return { why: "refused", by: null, at };
  if (end.kind !== "stopped") return undefined;
  if (end.by.kind !== "person" && end.by.kind !== "mate" && crew === undefined) return undefined;
  const author =
    end.by.kind === "person" &&
    run.principal.kind === "person" &&
    end.by.subject === run.principal.subject;
  return { why: author ? "withdrawn" : "stopped", by: end.by, at };
};

/**
 * Background work and its calls can outlive the run (`helperStillCalls`).
 * If the run ends while sending, `unsent` says whether the message may have arrived.
 */
export const endRun = (
  b: StepBuilder,
  run: RunRecord,
  end: RunEnd,
  source: RunEndSource,
  unsent: "refused" | "unknown" = "unknown",
  facts: EndFacts = {},
): void => {
  settleLateSteers(b, run);
  // A turn the person stopped is theirs to have ended, whatever ended it first.
  const stopped = end.kind === "stopped" || run.stopAsked !== null;
  const crew = forCrew(b.state, run, end, facts.detail);
  if (waitsInTurn(run)) {
    // An answer goes back to its question instead (`reopenCarried`).
    if (stopped) {
      const by = end.kind === "stopped" ? end.by : (run.stopAsked?.by ?? ENGINE);
      const goes = wordsGo(b.state, run, { kind: "stopped", by }, b.now);
      updatePerson(b, run, "refused", "it was stopped first", goes);
    } else if (crew?.takes === "words" && !crew.read) {
      updatePerson(b, run, "refused", undefined, "crew");
    } else if (answerCarried(b, run) !== undefined) updatePerson(b, run, "refused");
    else moveOutOfTurn(b, run);
  }
  for (const item of Object.values(b.state.items)) {
    if (item.runId !== run.id || item.body.kind === "work" || helperStillCalls(b.state, item))
      continue;
    if (crew?.takes === "words" && unreadSteer(item) && staysOpen(b.state, item, end, stopped)) {
      // Its crew sends it again: nothing else here may.
      const { unread: _unread, ...delivery } = item.body.delivery;
      b.emit({
        _tag: "ItemClosed",
        runId: run.id,
        itemId: item.id,
        body: { ...item.body, delivery: { ...delivery, crew: true } },
      });
      continue;
    }
    // The agent can still take the message in its next turn, and its session's end sends it again
    // (`settleLateSteers`).
    // Where no pickup is reported, one a Stop caught on its way waits for its steer to say how it went.
    if (
      stopped
        ? !reportsPickup(b.state) && steerOnItsWay(b.state, item)
        : staysUnread(b.state, item, end)
    )
      continue;
    if (stopped && unreadSteer(item) && reportsPickup(b.state)) {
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
  endRunRequests(b, run, end);
  const carried = answerCarried(b, run);
  if (carried !== undefined) {
    reopenCarried(b, carried, `The answer's message did not reach the agent (${end.kind}).`);
  }
  cancelWatchdog(b, run, "run ended");
  if (run.personBody?.delivery.state === "queued" && !waitsInTurn(run)) {
    const said = run.state === "sending" ? unsent : "refused";
    const goes = wordsGo(b.state, run, end, b.now, facts.detail);
    updatePerson(b, run, said, undefined, goes === "crew" || said === "refused" ? goes : undefined);
  }
  if (stopped) forgetUndrawn(b, "the person stopped its run");
  const recoverFirst =
    stopped &&
    run.sessionId !== null &&
    run.sendAttempts > 0 &&
    (run.state !== "sending" || unsent !== "refused") &&
    b.state.savedGeneration !== (b.state.session?.generation ?? b.state.threadGeneration);
  // A turn can end before the driver exits. Nothing else can use its unsaved thread.
  if (
    recoverFirst &&
    b.state.session?.id === run.sessionId &&
    source !== "inferred-from-close" &&
    source !== "inferred-from-restart" &&
    source !== "inferred-from-crash"
  )
    closeSession(b, "stop");
  const deadline = b.state.wakes[stopWakeId(b, run)];
  if (deadline !== undefined)
    b.emit({ _tag: "WakeCancelled", wakeId: deadline.id, reason: "run ended" });
  // Any other close under a Stop (its helpers', a failed interrupt's) says nothing of the agent.
  const unanswered =
    end.kind === "stopped" &&
    source === "inferred-from-close" &&
    run.stopAsked !== null &&
    b.now >= run.stopAsked.at + STOP_GRACE_MS;
  b.emit({
    _tag: "RunEnded",
    runId: run.id,
    end,
    source: unanswered ? "stop-unanswered" : source,
    ...facts,
    ...(crew === undefined ? {} : { crew }),
    ...(recoverFirst ? { recoverFirst: true as const } : {}),
  });
  if (recoverFirst && b.state.session?.id === run.sessionId)
    sessionClosed(b, run.sessionId, "stop");
};

/** Whether an unread steer would stay open past its turn's end, for its author or the next turn. */
const staysOpen = (
  state: ConversationState,
  item: OpenItem,
  end: RunEnd,
  stopped: boolean,
): boolean =>
  stopped ? reportsPickup(state) || steerOnItsWay(state, item) : staysUnread(state, item, end);

/**
 * Whether an unread steer outlives its turn's end. Where the driver reports pickup, always. Where it
 * reports none, only an end that takes the session with it leaves it unread: after any other the
 * session holds it, and the next turn there reads it. One still on its way says how it went when its
 * steer settles.
 */
const staysUnread = (state: ConversationState, item: OpenItem, end: RunEnd): boolean =>
  steerOnItsWay(state, item) ||
  (unheardSteer(state, item) && (reportsPickup(state) || SESSION_ENDS.has(end.kind)));

/**
 * A message that goes again on a new session: back to the head of the queue, as it was sent. One
 * the person asked to stop ends stopped instead: a resend never undoes a Stop. One sent again after
 * a cut that may have let it reach the agent (`resentAfter`) reads so to the agent; any other never
 * reached it.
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
  // Its turn had begun: it reads as waiting again until the next one does.
  if (run.state === "running") {
    cancelWatchdog(b, run, "its message goes again");
    updatePerson(b, run, "queued");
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
  delivery: "delivered" | "steered" | "in-turn" = "delivered",
  own: boolean | "from-work" = false,
): void => {
  b.emit({
    _tag: "RunStarted",
    runId: run.id,
    providerTurnId,
    turn,
    ...(own ? { own: true as const } : {}),
    ...(own === "from-work" ? { fromWork: true as const } : {}),
  });
  // The turn of a message the watchdog found stuck came after all.
  if (run.unresponsiveSince !== null) b.emit({ _tag: "RunResponsive", runId: run.id });
  endTurnDue(b);
  const brief = b.state.brief ?? null;
  // A message steered into a turn, or a turn the agent opened itself, carried no brief.
  if (
    brief !== null &&
    brief !== "due" &&
    delivery === "delivered" &&
    told.hearsWhere(run) &&
    needsPrepare(run)
  ) {
    b.emit({ _tag: "BriefGiven", runId: run.id });
  }
  updatePerson(b, run, delivery);
  armWatchdog(b, b.run(run.id), b.now);
  if (delivery !== "in-turn") wordsLeft(b, run);
};

/** A run's words went to the agent, and what they carried with them. */
export const wordsLeft = (b: StepBuilder, run: RunRecord): void => {
  sayAgain(b, run, "left");
  spendLostWorkNote(b, run);
  tellTaskStarted(b, run);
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

/** Only a message's author takes it back; a Mate takes back what it sent as before. */
export const refuseAnothers = (b: StepBuilder, author: Principal): void => {
  const presser = b.envelope.principal;
  if (author.kind === "person" && presser.kind === "person" && author.subject !== presser.subject)
    throw new Rejected("not-yours", "Only its author can take it back.");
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
