/**
 * `evolve(state, event)`: the one fold, shared by the actor after a commit and by rehydration
 * (snapshot plus tail). Pure; an event this build does not know only moves the head.
 *
 * @module engine/domain/evolve
 */
import {
  ENGINE_EVENT_VERSION,
  isMateTaskConversation,
  type EngineEvent,
  type ItemActor,
  type ItemBody,
  type ItemId,
  type KnownEngineEvent,
  type LeaseKept,
  type LeaseReleaseResult,
  type RunEnd,
  type RunId,
  type SessionId,
  type TurnHandle,
  taskIdFrom,
  WORK_ALIVE,
} from "@t3tools/contracts";
import { isCompactCommandMessage } from "@t3tools/shared/userAsk";

import { askQuestion } from "@t3tools/shared/askWords";
import type { Envelope, EventDraft } from "./command.ts";
import type { RunPreparedValue, SessionOpenedValue } from "./decide.effects.ts";
import { takesOnSend } from "./decide.taskChange.ts";
import { afterWords, askedByReports } from "./askedBy.ts";
import { joinsOrder } from "./itemFrom.ts";
import { answerHeard, asksAfter, outlivedBy } from "./mateAsks.ts";
import { maskSecrets } from "@t3tools/shared/messagePreview";
import { answerPreview } from "./rowText.ts";
import { RUN_MOVES } from "./runTable.ts";
import { takeBriefed, takeReleased } from "./takeTable.ts";
import {
  HELD_FOR_SEND,
  KEPT_ENDED_RUNS,
  afterModeSet,
  contentDigest,
  helperStillCalls,
  lastSaidOf,
  messageAbout,
  neverLetStart,
  passedOnAbout,
  returnedWords,
  runAbout,
  withAbout,
  type ConversationState,
  type HelperDrawn,
  type OpenItem,
  type PersonBody,
  type RunRecord,
  type ArmedWake,
} from "./state.ts";

/** Why a copy stayed: its own entry of the refusal alone, whose others are its siblings'. */
const keptOf = (
  result: Extract<LeaseReleaseResult, { readonly outcome: "refused" | "failed" }>,
  alias: string,
): LeaseKept => {
  const own =
    result.outcome === "refused" ? result.leases.find((left) => left.lease === alias) : undefined;
  const kept = {
    files: own?.unsaved?.files.length ?? 0,
    commits: own?.unsaved?.commits.length ?? 0,
    sessions: own?.inUse?.sessions ?? 0,
  };
  return kept.files + kept.commits + kept.sessions > 0 ? kept : { ...kept, unread: true };
};

/** Stamps drafts with the header the store writes: gapless seq after the head, one time. */
/** Closes that replace a session (a model switch, a setting, replaced tools, another person's login): the next one resumes it. */
const REPLACING_CLOSES: ReadonlySet<string> = new Set(["model", "settings", "tools", "login"]);

export const stampEvents = (
  headSeq: number,
  envelope: Pick<Envelope, "commandId" | "conversationId">,
  drafts: ReadonlyArray<EventDraft>,
  at: number,
): ReadonlyArray<KnownEngineEvent> =>
  drafts.map(
    (draft, index) =>
      ({
        ...draft,
        v: ENGINE_EVENT_VERSION,
        conversationId: envelope.conversationId,
        seq: headSeq + index + 1,
        at,
        commandId: envelope.commandId,
      }) as KnownEngineEvent,
  );

const withRun = (
  state: ConversationState,
  id: RunId | null,
  update: (run: RunRecord) => RunRecord,
): ConversationState => {
  if (id === null) return state;
  const run = state.runs[id];
  return run === undefined ? state : { ...state, runs: { ...state.runs, [id]: update(run) } };
};

/**
 * A run reaches its agent on the session it is sent on or the agent opened its turn on: it ran on
 * that session's driver, switched where the run before it that reached one ran on another. Set
 * once; a run whose session the state no longer holds keeps none.
 */
const ranOn = (
  state: ConversationState,
  id: RunId,
  sessionId: SessionId | null,
): ConversationState => {
  const run = state.runs[id];
  const session = state.session;
  if (run === undefined || run.agent !== null || session === null || session.id !== sessionId)
    return state;
  const switched = state.lastRunDriver !== null && state.lastRunDriver !== session.driver;
  return {
    ...withRun(state, id, (each) => ({ ...each, agent: { driver: session.driver, switched } })),
    lastRunDriver: session.driver,
  };
};

const without = <V>(record: Readonly<Record<string, V>>, key: string): Record<string, V> => {
  const { [key]: _removed, ...rest } = record;
  return rest;
};

const KEPT_RESTART_TARGETS = 32;

const forgetRestartTarget = (state: ConversationState, id: string) =>
  state.restartTargets.filter((target) => target.id !== id);

const withTurn = (state: ConversationState, turn: string, run: RunId): ConversationState =>
  state.turns[turn] === run ? state : { ...state, turns: { ...state.turns, [turn]: run } };

const touch = (state: ConversationState, id: RunId | null, at: number) =>
  withRun(state, id, (run) => ({ ...run, lastActivityAt: at }));

/** Where the agent's own words in a run stand after one of its items said this (`lastSaid`). */
const said = (
  state: ConversationState,
  id: RunId | null,
  by: ItemActor | undefined,
  body: ItemBody,
): ConversationState => {
  if (by?.kind !== "mate") return state;
  const next = lastSaidOf(body);
  return next === undefined ? state : withRun(state, id, (run) => ({ ...run, lastSaid: next }));
};

/**
 * A taken task's brief, in a conversation that is not the Mate's tasks one, takes the task into it,
 * last of `takes`, where a second Take of it moves it.
 */
const takenInto = (
  state: ConversationState,
  body: Extract<ItemBody, { kind: "person" }>,
  runId: RunId | null,
): ConversationState => {
  const taskId = taskIdFrom(body.from);
  if (taskId === undefined || isMateTaskConversation(state.conversationId)) return state;
  const source = body.from.kind === "task" ? body.from.source : undefined;
  const title = source !== undefined && "title" in source ? source.title : undefined;
  const number = runId === null ? undefined : state.runs[runId]?.takeNumber;
  return { ...state, takes: takeBriefed(state.takes, taskId, state.headSeq, title, number) };
};

/** What a question asked by message asks, by question id: its answer's message names each. */
const askedQuestions = (
  questions: ReadonlyArray<unknown>,
): ReadonlyArray<{ readonly id: string; readonly question: string }> =>
  questions.flatMap((entry) => {
    const { id, question } = (entry ?? {}) as {
      readonly id?: unknown;
      readonly question?: unknown;
    };
    return typeof id === "string" && typeof question === "string" ? [{ id, question }] : [];
  });

/** The ends whose words or work a later run may still take up. */
const BROKE_OFF: ReadonlySet<string | undefined> = new Set<RunEnd["kind"]>([
  "failed",
  "crashed",
  "cut-by-restart",
  "usage-limit",
]);

/** `ended`, and each run that it, a run not ended yet or an armed wake goes on with, back to the first. */
const goneOnWith = (state: ConversationState, ended: RunId): ReadonlySet<RunId> => {
  const found = new Set<RunId>();
  const starts = [
    ended,
    ...Object.values(state.wakes).map((wake) => wake.joins),
    ...Object.values(state.runs).map((run) => (run.state === "ended" ? null : run.joins)),
  ];
  for (let id of starts)
    while (id !== null && !found.has(id)) {
      found.add(id);
      const run: RunRecord | undefined = state.runs[id];
      id = BROKE_OFF.has(run?.end?.kind) ? (run?.joins ?? null) : null;
    }
  return found;
};

/** The runs whose helpers are still at work: a helper and its calls close with their own events. */
const helpersAtWork = (state: ConversationState): ReadonlyArray<string | null> =>
  Object.values(state.items).flatMap((item) =>
    (item.body.kind === "work" && WORK_ALIVE.has(item.body.status)) || helperStillCalls(state, item)
      ? [item.runId]
      : [],
  );

/** Older events have no turn attribution when two turns shared a run. */
const savedExchange = (state: ConversationState, event: KnownEngineEvent): boolean => {
  if (
    event._tag !== "ItemOpened" &&
    event._tag !== "ItemUpdated" &&
    event._tag !== "ItemClosed" &&
    event._tag !== "RequestOpened"
  )
    return false;
  const run = event.runId === null ? undefined : state.runs[event.runId];
  if (
    !run ||
    run.maintenance ||
    run.state === "ended" ||
    run.turn === null ||
    run.sessionId !== state.session?.id ||
    state.session.generation !== state.threadGeneration ||
    (run.sendAttempts === 0 && run.personBody?.delivery.state !== "steered")
  )
    return false;
  if (event._tag === "RequestOpened")
    return (
      event.byHelper !== true &&
      event.parks === run.turn &&
      (event.ask.kind === "approval" || event.ask.kind === "question")
    );
  if (event.primary === false || (event.primary === undefined && run.filed?.length)) return false;
  if (event._tag === "ItemClosed" && event.primary === undefined) return false;
  const item = event._tag === "ItemOpened" ? event : state.items[event.itemId];
  return (
    item?.runId === run.id &&
    item.key !== null &&
    item.by.kind === "mate" &&
    event.body.kind === "note" &&
    event.body.text.trim() !== ""
  );
};

export const evolve = (previous: ConversationState, event: EngineEvent): ConversationState => {
  const state: ConversationState = { ...previous, headSeq: event.seq, observedAt: event.at };
  if (event._tag === "Unknown") return state;
  if (state.savedGeneration !== state.threadGeneration && savedExchange(state, event))
    return evolveKnown({ ...state, savedGeneration: state.threadGeneration }, event);
  return evolveKnown(state, event);
};

/**
 * What a moved message (`movedTo`) was sent into, or the run whose turn ended before its own words
 * left: for a message folded into another, that other's run.
 */
const movedFrom = (state: ConversationState, to: ItemId): OpenItem | RunRecord | undefined => {
  const item = Object.values(state.items).find(
    ({ body }) => body.kind === "person" && body.movedTo === to,
  );
  if (item !== undefined) return item;
  const run = Object.values(state.runs).find(({ personBody }) => personBody?.movedTo === to);
  return run?.end?.kind === "folded" ? state.runs[run.end.into] : run;
};

const replacesWork = (body: PersonBody, run: RunRecord | undefined): boolean =>
  !joinsOrder(body.from) &&
  !run?.maintenance &&
  !isCompactCommandMessage({ role: "user", text: body.text, attachments: body.attachments });

/**
 * The latest message whose sender it replaces the work before for, once `gone` ended: one taken
 * back or stopped while it waited replaces nothing.
 */
const lastPersonSeqAfter = (state: ConversationState, gone: RunRecord | undefined): number => {
  if (gone === undefined || !neverLetStart(gone) || gone.sinceSeq !== state.lastPersonSeq)
    return state.lastPersonSeq;
  const replacing = Object.values(state.runs).filter(
    (run) =>
      run.trigger.kind === "person" &&
      run.personBody !== null &&
      replacesWork(run.personBody, run) &&
      !neverLetStart(run) &&
      movedFrom(state, run.trigger.itemId) === undefined,
  );
  return Math.max(0, ...replacing.map((run) => run.sinceSeq));
};

/**
 * The run whose limit a run the engine queues keeps: the one it joins, the one that set the wake it
 * starts from (held while that wake is armed), else its person's latest.
 */
const goneOnFrom = (
  state: ConversationState,
  { joins, trigger, principal }: Extract<KnownEngineEvent, { _tag: "RunQueued" }>,
): RunRecord | undefined => {
  if (joins !== null) return state.runs[joins];
  if (trigger.kind !== "wake" || principal.kind !== "person") return undefined;
  const fired = state.firedWake;
  if (fired !== null && fired.id === trigger.wakeId && fired.joins !== null)
    return state.runs[fired.joins];
  return Object.values(state.runs)
    .filter((run) => run.principal.kind === "person" && run.principal.subject === principal.subject)
    .reduce<RunRecord | undefined>(
      (latest, run) => (latest === undefined || run.ordinal > latest.ordinal ? run : latest),
      undefined,
    );
};

/** `runId` takes up `from`'s work: it works on what `from` was about too (`RunRecord.takenAbout`). */
const takeAbout = (
  state: ConversationState,
  runId: RunId,
  from: RunRecord | undefined,
): ConversationState =>
  from === undefined
    ? state
    : withRun(state, runId, (run) => ({
        ...run,
        takenAbout: withAbout(run.takenAbout, runAbout(from)),
      }));

/** A turn the agent opened itself took one finished result, and a schedule that fired with it. */
const ownTurnOpened = (state: ConversationState): ConversationState => ({
  ...state,
  reportsDue: state.reportsDue.slice(1),
  firedWake: state.firedWake?.kind === "agent-schedule" ? null : state.firedWake,
});

/**
 * The task a turn the agent opened itself works on when it joins `latest` only as the last that
 * ran: none when that run never started, or when a schedule set by other work opened it. That is
 * the schedule that fired since `latest`, else the armed one due first: its turn can open before
 * the engine sees it fire.
 */
const ownTurnTask = (state: ConversationState, latest: RunRecord | undefined): string | null => {
  if (latest === undefined || latest.startedAt === null) return null;
  const { firedWake } = state;
  const opener =
    firedWake !== null && firedWake.seq > latest.seq
      ? firedWake
      : Object.values(state.wakes)
          .filter((wake) => wake.kind === "agent-schedule")
          .reduce<ArmedWake | undefined>(
            (next, wake) => (next === undefined || wake.dueAt < next.dueAt ? wake : next),
            undefined,
          );
  if (opener === undefined) return latest.taskId;
  const task = opener.joins === null ? null : (state.runs[opener.joins]?.taskId ?? null);
  return task === latest.taskId ? task : null;
};

const evolveKnown = (state: ConversationState, event: KnownEngineEvent): ConversationState => {
  switch (event._tag) {
    case "RunQueued": {
      const { trigger } = event;
      const previousRun = event.joins === null ? undefined : state.runs[event.joins];
      // A person's message moved from the turn it was sent into keeps the limit it had there.
      const goesOnFrom =
        trigger.kind === "person" ? movedFrom(state, trigger.itemId) : goneOnFrom(state, event);
      const run: RunRecord = {
        id: event.runId,
        ordinal: event.ordinal,
        seq: event.seq,
        sinceSeq: event.seq,
        askedBy: event.askedBy ?? null,
        trigger: event.trigger,
        joins: event.joins,
        taskId:
          event.joinsLatest === true
            ? ownTurnTask(state, previousRun)
            : (previousRun?.taskId ?? null),
        principal: event.principal,
        maintenance: event.maintenance,
        text: event.text,
        state: RUN_MOVES.RunQueued.to,
        sessionId: null,
        agent: null,
        providerTurnId: null,
        turn: null,
        waitingOn: null,
        stopAsked: null,
        end: null,
        endSource: null,
        queuedAt: event.at,
        admittedAt: null,
        startedAt: null,
        endedAt: null,
        lastActivityAt: null,
        unresponsiveSince: null,
        nextItemOrdinal: 1,
        nextRequestOrdinal: 1,
        lastAskedBeforeItem: 0,
        sessionOpenAttempts: 0,
        sendAttempts: 0,
        prepare: "none",
        preparedFor: null,
        prepareAsks: 0,
        personBody: null,
        aimed: [],
        takenAbout: [],
        // Only the latest that ran, nothing it is known to go on with: none of its Drafts.
        joinedAbout:
          event.joins === null ||
          event.joinsLatest === true ||
          state.runs[event.joins] === undefined
            ? []
            : passedOnAbout(state.runs[event.joins]!),
        wokeAbout: event.about === undefined ? [] : [event.about],
        folded: [],
        interactionMode: event.interactionMode ?? "default",
        ...(event.locale === undefined ? {} : { locale: event.locale }),
        ...(event.attachments === undefined ? {} : { attachments: event.attachments }),
        awaitsMessage: false,
        lastSaid: null,
        ...(goesOnFrom?.modeAtMost === undefined ? {} : { modeAtMost: goesOnFrom.modeAtMost }),
      };
      const next: ConversationState = {
        ...state,
        runs: { ...state.runs, [run.id]: run },
        queue: [...state.queue, run.id],
        nextRunOrdinal: Math.max(state.nextRunOrdinal, event.ordinal + 1),
        latestRunId: run.id,
        // The schedule's own run took it: nothing that finishes later came with it.
        firedWake:
          trigger.kind === "wake" && trigger.cause === "agent-schedule" ? null : state.firedWake,
        interactionMode:
          event.trigger.kind === "person" ? run.interactionMode : state.interactionMode,
      };
      // A restart's continuation, or a person's press that goes on with the cut run, continues it.
      const continuesCut =
        (event.trigger.kind === "wake" && event.trigger.cause === "restart-continuation") ||
        (event.trigger.kind === "person" && event.joins !== null);
      return continuesCut
        ? withRun(next, event.joins, (joined) =>
            joined.end?.kind === "cut-by-restart"
              ? { ...joined, end: { ...joined.end, continuedBy: run.id } }
              : joined,
          )
        : next;
    }
    case "RunAdmitted":
      return withRun(
        {
          ...state,
          queue: state.queue.filter((id) => id !== event.runId),
          activeRunId: event.runId,
        },
        event.runId,
        (run) => ({ ...run, state: RUN_MOVES.RunAdmitted.to, admittedAt: event.at }),
      );
    case "RunSending": {
      // The engine's handle for the message it sends is the run's own id.
      const principal = state.runs[event.runId]?.principal;
      const holding: ConversationState =
        principal?.kind === "task" ? { ...state, sessionTask: principal.taskId } : state;
      // The task this send tells the agent is the conversation's chapter from now on.
      const sent = state.runs[event.runId];
      const chaptered: ConversationState =
        sent === undefined ? holding : { ...holding, takes: takesOnSend(holding, sent) };
      const sending = withRun(
        withTurn(chaptered, event.runId, event.runId),
        event.runId,
        (run) => ({
          ...run,
          state: RUN_MOVES.RunSending.to,
          sessionId: event.sessionId,
          turn: run.turn ?? (event.runId as string as TurnHandle),
        }),
      );
      return ranOn(sending, event.runId, event.sessionId);
    }
    case "RunStarted": {
      // A turn the agent opened itself took one finished result.
      const took = event.own === true ? ownTurnOpened(state) : state;
      // A turn filed under a run that a message then went into is that message's run's alone; when
      // a steer into that run opened it, the message's run goes on with what that run was about.
      const filer = event.turn === null ? undefined : state.turns[event.turn];
      const filedRun = filer === undefined || filer === event.runId ? undefined : took.runs[filer];
      const into =
        filedRun?.filed?.some((filed) => filed.turn === event.turn && !filed.own) === true;
      const restricted =
        filer !== undefined &&
        took.runs[filer]?.filed?.some((filed) => filed.turn === event.turn && filed.restricted);
      const ownAsker =
        event.own === true && state.runs[event.runId]?.trigger.kind === "person"
          ? askedByReports(state, event.at, event.fromWork === true)
          : filedRun?.askedBy;
      const given = withRun(took, filer ?? null, (run) =>
        run.filed === undefined
          ? run
          : { ...run, filed: run.filed.filter((filed) => filed.turn !== event.turn) },
      );
      const taken = into ? takeAbout(given, event.runId, filedRun) : given;
      const turned = event.turn === null ? taken : withTurn(taken, event.turn, event.runId);
      const running = withRun(turned, event.runId, (run) => ({
        ...run,
        askedBy:
          restricted || (ownAsker !== undefined && ownAsker !== run.askedBy) ? null : run.askedBy,
        state: RUN_MOVES.RunStarted.to,
        startedAt: event.at,
        providerTurnId: event.providerTurnId,
        turn: event.turn ?? run.turn,
        sessionId: run.sessionId ?? state.session?.id ?? null,
        lastActivityAt: event.at,
      }));
      return ranOn(running, event.runId, running.runs[event.runId]?.sessionId ?? null);
    }
    case "TurnFiled": {
      const filed = withRun(withTurn(state, event.turn, event.runId), event.runId, (run) => ({
        ...run,
        filed: [
          ...(run.filed ?? []),
          {
            turn: event.turn,
            providerTurnId: event.providerTurnId,
            own: event.own,
            ...(event.own &&
            askedByReports(state, event.at, event.fromWork === true) !== run.askedBy
              ? { restricted: true as const }
              : {}),
          },
        ],
      }));
      // A turn the agent opened itself took one finished result.
      return event.own ? ownTurnOpened(filed) : filed;
    }
    case "TaskTakeHeld": {
      const { take } = event;
      if (take === undefined) return state;
      return withRun(state, event.runId, (run) => ({ ...run, takeNumber: take }));
    }
    case "TaskTakeReleased":
      // HQ stopped the task or put it back: it is no longer this Mate's to name on a Draft.
      return { ...state, takes: takeReleased(state.takes, event.taskId) };
    case "RunWaiting":
      return withRun(state, event.runId, (run) => ({
        ...run,
        state: RUN_MOVES.RunWaiting.to,
        waitingOn: event.requestId,
        waitingFrom: event.at,
      }));
    case "RunResumed":
      return withRun(state, event.runId, ({ waitingFrom, ...run }) => ({
        ...run,
        state: RUN_MOVES.RunResumed.to,
        waitingOn: null,
        ...(waitingFrom === undefined
          ? {}
          : { waitedMs: (run.waitedMs ?? 0) + Math.max(0, event.at - waitingFrom) }),
        lastActivityAt: event.at,
        unresponsiveSince: null,
      }));
    case "RunStopAsked":
      return withRun(state, event.runId, (run) => ({
        ...run,
        // A person's own Stop of a crewmate's turn stands over its crew's, whichever came first.
        stopAsked:
          run.stopAsked?.crew === false
            ? run.stopAsked
            : {
                by: event.by,
                at: run.stopAsked?.at ?? event.at,
                ...(event.crew === undefined ? {} : { crew: event.crew }),
              },
      }));
    case "RunEnded": {
      const end = event.end;
      const folded = state.runs[event.runId];
      const body = folded?.personBody ?? null;
      const trigger = folded?.trigger;
      // A message folded into a later run goes in that run's turn, after the ones folded before it.
      const carried =
        end.kind === "folded" && folded !== undefined && body !== null && trigger?.kind === "person"
          ? withRun(state, end.into, (run) => ({
              ...run,
              folded: [
                ...run.folded,
                { runId: folded.id, itemId: trigger.itemId, text: folded.text, body },
              ],
            }))
          : state;
      // One stopped before its message was sent went on with nothing: the run a restart cut waits again.
      const unsent = end.kind === "stopped" && folded?.turn === null;
      const unjoined = unsent
        ? withRun(carried, folded.joins, (joined) =>
            joined.end?.kind === "cut-by-restart" && joined.end.continuedBy === folded.id
              ? {
                  ...joined,
                  end: {
                    ...joined.end,
                    continuedBy: null,
                    // One the engine queued goes on by itself no more.
                    notContinued: joined.end.notContinued ?? "its person stopped it",
                  },
                }
              : joined,
          )
        : carried;
      const ended = withRun(unjoined, event.runId, (run) => ({
        ...run,
        state: RUN_MOVES.RunEnded.to,
        end: event.end,
        endSource: event.source,
        endedAt: event.at,
        waitingOn: null,
        awaitsMessage: false,
      }));
      let recovery: Partial<ConversationState> = {};
      if (event.recoverFirst === true) {
        const prior = folded?.recoveredHistory ?? state.recovery;
        const items = [
          ...(prior?.items ?? []),
          ...(folded?.folded.map((message) => message.itemId) ?? []),
          ...(trigger?.kind === "person" ? [trigger.itemId] : []),
        ];
        recovery = {
          threadGeneration: state.threadGeneration + 1,
          context: null,
          lastNativeRef: null,
          rotatingFrom: null,
          rotation: null,
          brief: "due",
          recovery: { runId: event.runId, items },
        };
      }
      const all = [...state.endedRuns.filter((id) => id !== event.runId), event.runId];
      const needed = new Set([...goneOnWith(ended, event.runId), ...helpersAtWork(ended)]);
      // A queue can fold more runs than the history keeps before the next turn even starts.
      for (const item of Object.values(ended.items)) {
        if (item.body.kind === "person" && item.runId !== null) needed.add(item.runId);
      }
      // Words that came back stay their author's until a composer took them.
      for (const run of Object.values(ended.runs)) {
        if (returnedWords(run)) needed.add(run.id);
      }
      // What still asks a person keeps its turn and Draft, and a carried answer can ask again.
      for (const request of Object.values(ended.requests)) needed.add(request.runId);
      for (const request of Object.values(ended.answering)) needed.add(request.runId);
      const dropped = new Set(all.slice(0, -KEPT_ENDED_RUNS).filter((id) => !needed.has(id)));
      const pruned = new Set<string | null>([...dropped].filter((id) => id !== state.latestRunId));
      const prune = pruned.size > 0;
      const keep = <V>(
        record: Readonly<Record<string, V>>,
        runOf: (value: V, key: string) => string | null,
      ) =>
        prune
          ? Object.fromEntries(Object.entries(record).filter(([k, v]) => !pruned.has(runOf(v, k))))
          : record;
      return {
        ...ended,
        runs: keep(ended.runs, (_, id) => id),
        turns: keep(ended.turns, (run) => run),
        items: keep(ended.items, (item) => item.runId),
        closedItems: keep(ended.closedItems, (_, run) => run),
        askedKeys: keep(ended.askedKeys, (run) => run),
        helpersDrew: prune
          ? ended.helpersDrew.filter((drawn) => !pruned.has(drawn.runId))
          : ended.helpersDrew,
        lastPersonSeq: lastPersonSeqAfter(ended, ended.runs[event.runId]),
        queue: state.queue.filter((id) => id !== event.runId),
        activeRunId: state.activeRunId === event.runId ? null : state.activeRunId,
        endedRuns: all.filter((id) => !dropped.has(id)),
        context: event.context === undefined ? state.context : event.context,
        ...recovery,
        usageLimit:
          event.end.kind === "usage-limit"
            ? { at: event.at, credentialFingerprint: event.credentialFingerprint ?? null }
            : state.usageLimit,
        pausedUntil: pauseAfter(event.end, state.pausedUntil),
        // A fold is no turn's end: the probe's delay waits for the turn that carries it.
        usageProbeMs:
          event.end.kind === "usage-limit" || event.end.kind === "folded"
            ? state.usageProbeMs
            : null,
        // A later run a message started ended: what was asked before it is waited on no more.
        awaits: outlivedBy(state.awaits, state.runs[event.runId]),
      };
    }
    case "RunRequeued":
      return withRun(
        {
          ...state,
          // The brief it began with went with it: the next session reads the record into one anew.
          recovery: state.runs[event.runId]?.recoveredHistory ?? state.recovery ?? null,
          brief: state.runs[event.runId]?.briefed === true ? "due" : (state.brief ?? null),
          queue: [event.runId, ...state.queue.filter((id) => id !== event.runId)],
          activeRunId: state.activeRunId === event.runId ? null : state.activeRunId,
        },
        event.runId,
        ({ briefed: _given, recoveredHistory: _history, ...run }) => ({
          ...run,
          state: RUN_MOVES.RunRequeued.to,
          sessionId: null,
          turn: null,
          providerTurnId: null,
          admittedAt: null,
          startedAt: null,
          // Who may use the agent, and as which account, may have changed since: asked anew.
          prepare: run.prepare === "done" ? "none" : run.prepare,
          awaitsMessage: false,
          unresponsiveSince: null, // its next send is watched afresh
          ...(event.resentAfter === undefined ? {} : { resentAfter: event.resentAfter }),
        }),
      );
    case "RunTakenUp":
      return withRun(state, event.runId, (run) => ({ ...run, maintenance: false }));
    case "RunNamedDraft":
      return withRun(state, event.runId, (run) => ({
        ...run,
        named: withAbout(run.named ?? [], [event.draft]),
      }));
    case "RunDrew":
      return withRun(state, event.runId, (run) => {
        const { design, file, how } = event;
        const drew = run.drew ?? [];
        const at = drew.findIndex((drawn) => drawn.design === design && drawn.file === file);
        const drawn = how === null ? [] : [{ design, file, ...(how === undefined ? {} : { how }) }];
        return { ...run, drew: drew.toSpliced(at === -1 ? drew.length : at, 1, ...drawn) };
      });
    case "HelpersTold": {
      const told = new Set(event.helpers);
      return {
        ...state,
        closedItems: Object.fromEntries(
          Object.entries(state.closedItems).map(([runId, closed]) => [
            runId,
            Object.keys(closed).some((key) => told.has(key))
              ? Object.fromEntries(
                  Object.entries(closed).map(([key, item]) => [
                    key,
                    told.has(key) ? { ...item, toldIn: event.runId } : item,
                  ]),
                )
              : closed,
          ]),
        ),
      };
    }
    case "HelperDrew": {
      const { runId, design, file, how, helper } = event;
      const same = (each: { readonly design: string; readonly file: string }) =>
        each.design === design && each.file === file;
      const at = state.helpersDrew.findIndex((drawn) => drawn.runId === runId && same(drawn));
      const held = state.helpersDrew[at];
      const helpers = held?.helpers ?? [];
      const drawn: HelperDrawn = {
        runId,
        design,
        file,
        how,
        own: held === undefined ? (state.runs[runId]?.drew?.find(same)?.how ?? null) : held.own,
        helpers: helper === null || helpers.includes(helper) ? helpers : [...helpers, helper],
      };
      return {
        ...state,
        helpersDrew: state.helpersDrew.toSpliced(
          at === -1 ? state.helpersDrew.length : at,
          1,
          drawn,
        ),
      };
    }
    case "RunNotContinued":
      return withRun(state, event.runId, (run) =>
        run.end?.kind === "cut-by-restart"
          ? { ...run, end: { ...run.end, notContinued: event.reason } }
          : run,
      );
    case "RunUnresponsive":
      return withRun(state, event.runId, (run) => ({
        ...run,
        unresponsiveSince: event.silentSince,
      }));
    case "RunResponsive":
      return withRun(state, event.runId, (run) => ({
        ...run,
        unresponsiveSince: null,
        lastActivityAt: event.at,
      }));
    case "ItemOpened": {
      const body = event.body;
      const words = body.kind === "person" ? { ...state, lastWordSeq: event.seq } : state;
      const counted = withRun(said(words, event.runId, event.by, body), event.runId, (run) => {
        const own =
          body.kind === "person" &&
          run.trigger.kind === "person" &&
          run.trigger.itemId === event.itemId;
        // A message the agent refused names nothing it works on.
        const named =
          body.kind === "person" && body.delivery.state !== "refused"
            ? messageAbout(body)
            : undefined;
        return {
          ...run,
          askedBy:
            body.kind === "person" &&
            body.delivery.state === "steered" &&
            event.by.kind === "person"
              ? afterWords(run.askedBy, event.by.principal)
              : run.askedBy,
          nextItemOrdinal: run.nextItemOrdinal + 1,
          lastActivityAt: body.kind === "person" ? run.lastActivityAt : event.at,
          sinceSeq: own ? event.seq : run.sinceSeq,
          aimed:
            named === undefined
              ? run.aimed
              : [...run.aimed, { itemId: event.itemId, draft: named }],
          personBody: own ? body : run.personBody,
          // Words of no task keep the task of the run they go on with.
          taskId: own ? (taskIdFrom(body.from) ?? run.taskId) : run.taskId,
          // A person's message reached the sleeping turn: it no longer waits for one.
          awaitsMessage: body.kind === "person" ? false : run.awaitsMessage,
        };
      });
      if (body.kind === "person" && body.delivery.state !== "steered") {
        const run = event.runId === null ? undefined : counted.runs[event.runId];
        // An answer to a message it sent takes that message off what it waits on.
        const answered = {
          ...counted,
          ...asksAfter(counted, body, event.itemId, {
            ordinal: run?.ordinal ?? 0,
            at: event.at,
          }),
        };
        // Only a message waiting for its own run is newer work; another Mate's is never the
        // person writing, a task's brief or a word on it joins the order, and one moved here from the turn it
        // was sent into (`queueSteered`) is no new one: none replaces the work before it.
        const taken = takenInto(answered, body, event.runId);
        const moved = movedFrom(state, event.itemId) !== undefined;
        const replaces = replacesWork(body, run);
        return body.delivery.state === "queued" && replaces && !moved
          ? { ...taken, lastPersonSeq: event.seq }
          : taken;
      }
      // A steered message joins the run, open with it: its steer's outcome may still change it.
      return {
        ...(body.kind === "person" ? takenInto(counted, body, event.runId) : counted),
        items: {
          ...counted.items,
          [event.itemId]: {
            id: event.itemId,
            runId: event.runId,
            key: event.key,
            by: event.by,
            body: event.body,
            seq: event.seq,
            at: event.at,
          },
        },
      };
    }
    case "ItemUpdated": {
      const item = state.items[event.itemId];
      const body = event.body;
      const touched =
        body.kind === "person"
          ? withRun(state, event.runId, (run) => {
              const own = run.trigger.kind === "person" && run.trigger.itemId === event.itemId;
              // A steer the agent refused never reached it, and one it moved behind the turn is
              // another run's: the run is not about its Draft.
              const refused =
                (body.delivery.state === "refused" || body.movedTo !== undefined) &&
                run.aimed.some((message) => message.itemId === event.itemId);
              return own || refused
                ? {
                    ...run,
                    ...(own ? { personBody: body } : {}),
                    ...(refused
                      ? { aimed: run.aimed.filter((message) => message.itemId !== event.itemId) }
                      : {}),
                  }
                : run;
            })
          : touch(said(state, event.runId, item?.by, body), event.runId, event.at);
      if (item !== undefined) {
        return {
          ...touched,
          items: { ...touched.items, [item.id]: { ...item, body: event.body } },
        };
      }
      // An item closed before in its run: its body changed in place (an upsert after its turn's end).
      const runId = event.runId;
      const runClosed = runId === null ? undefined : touched.closedItems[runId];
      const closed =
        runClosed === undefined
          ? undefined
          : Object.entries(runClosed).find(([, c]) => c.itemId === event.itemId);
      if (runId === null || runClosed === undefined || closed === undefined) return touched;
      return {
        ...touched,
        closedItems: {
          ...touched.closedItems,
          [runId]: {
            ...runClosed,
            [closed[0]]: {
              ...closed[1],
              digest: contentDigest(event.body),
              // A helper its own background job wakes works again under its closed item.
              ...(event.body.kind === "work" && event.body.workKind === "helper"
                ? { helper: event.body.status }
                : {}),
            },
          },
        },
      };
    }
    case "ItemClosed": {
      const body = event.body;
      // A message taken back after the Stop that left it unread never reached the agent: the run
      // is not about its Draft.
      const unsaid =
        body.kind === "person" && body.takenBack === true
          ? withRun(state, event.runId, (run) => ({
              ...run,
              aimed: run.aimed.filter((message) => message.itemId !== event.itemId),
            }))
          : state;
      const touched = touch(
        said(unsaid, event.runId, state.items[event.itemId]?.by, event.body),
        event.runId,
        event.at,
      );
      const item = touched.items[event.itemId];
      return {
        ...touched,
        ...(body.kind === "note" && item?.by.kind === "mate"
          ? {
              answerLine: {
                runId: event.runId,
                text: answerPreview(body.text),
              },
            }
          : {}),
        // A message it sent another Mate: waited on until its answer comes.
        ...asksAfter(touched, event.body, event.itemId, {
          ordinal: event.runId === null ? 0 : (touched.runs[event.runId]?.ordinal ?? 0),
          at: event.at,
        }),
        items: without(touched.items, event.itemId),
        // Only an item with the driver's key is kept closed; every such item has a run.
        closedItems:
          item === undefined || item.key === null || event.runId === null
            ? touched.closedItems
            : {
                ...touched.closedItems,
                [event.runId]: {
                  ...touched.closedItems[event.runId],
                  [item.key]: {
                    itemId: event.itemId,
                    digest: contentDigest(event.body),
                    ...(item.by.kind === "engine" ? { notAgents: true as const } : {}),
                    ...(event.body.kind === "work" && event.body.endedAt !== undefined
                      ? { endedAt: event.body.endedAt }
                      : {}),
                    ...(event.body.kind === "work" && event.body.workKind === "helper"
                      ? { helper: event.body.status }
                      : {}),
                  },
                },
              },
      };
    }
    case "RequestOpened": {
      const counted = withRun(state, event.runId, (run) => ({
        ...run,
        nextRequestOrdinal: run.nextRequestOrdinal + 1,
        lastAskedBeforeItem: run.nextItemOrdinal,
        lastActivityAt: event.at,
      }));
      return {
        ...counted,
        askedKeys: { ...counted.askedKeys, [event.key]: event.runId },
        requests: {
          ...counted.requests,
          [event.requestId]: {
            id: event.requestId,
            runId: event.runId,
            key: event.key,
            answerable: event.answerable,
            opened: {
              seq: event.seq,
              at: event.at,
              words: maskSecrets(askQuestion(event.ask) ?? "").slice(0, 280),
            },
            principal: event.principal,
            answers: 0,
            kind: event.ask.kind,
            ...(event.byHelper === true ? { byHelper: true as const } : {}),
            ...(event.parks === undefined ? {} : { parks: event.parks }),
            ...(event.ask.kind === "question"
              ? event.ask.dismissible
                ? { dismissible: true, questions: askedQuestions(event.ask.questions) }
                : { asked: event.ask.questions }
              : {}),
            ...(event.ask.kind === "approval" && event.ask.options !== undefined
              ? { options: event.ask.options }
              : {}),
            ...(event.ask.kind === "vault"
              ? {
                  vault: {
                    key: event.ask.key,
                    scope: event.ask.scope,
                    ...(event.ask.replace === undefined ? {} : { replace: event.ask.replace }),
                    askedAt: event.at,
                  },
                }
              : {}),
            ...(event.ask.kind === "secret"
              ? {
                  secret: {
                    key: event.ask.key,
                    scope: event.ask.scope,
                    environment: event.ask.environment,
                    ...(event.ask.restart === undefined ? {} : { restart: event.ask.restart }),
                    askedAt: event.at,
                  },
                }
              : {}),
            ...(event.ask.kind === "origin"
              ? { origin: { url: event.ask.url, repo: event.ask.repo } }
              : {}),
            ...(event.ask.kind === "mirror" ? { mirror: { repo: event.ask.repo } } : {}),
            ...(event.ask.kind === "github-send"
              ? {
                  githubSend: {
                    repo: event.ask.repo,
                    change: event.ask.change,
                    head: event.ask.head,
                  },
                }
              : {}),
            ...(event.ask.kind === "start"
              ? {
                  start: {
                    id: event.ask.start.id,
                    repo: event.ask.start.repo,
                    ...(event.ask.start.branch === undefined
                      ? {}
                      : { branch: event.ask.start.branch }),
                    candidates: event.ask.start.candidates,
                    ...(event.ask.start.places === undefined
                      ? {}
                      : { places: event.ask.start.places }),
                  },
                }
              : {}),
            ...(event.ask.kind === "board" ? { board: { title: event.ask.title } } : {}),
            ...(event.ask.kind === "board-plan"
              ? { boardPlan: { titles: event.ask.tasks.map((task) => task.title) } }
              : {}),
          },
        },
      };
    }
    case "RequestAnswered": {
      const request = state.requests[event.requestId];
      // Keyed by what carries the answer: its respond call, or the run of the message carrying it.
      const carrier = event.bySend ?? event.effectId;
      const target =
        request?.secret !== undefined
          ? { id: event.requestId, secret: request.secret }
          : request?.vault !== undefined
            ? { id: event.requestId, vault: request.vault }
            : undefined;
      return {
        ...withRun(state, event.runId, (run) => ({
          ...run,
          askedBy: afterWords(run.askedBy, event.by),
        })),
        requests: without(state.requests, event.requestId),
        restartTargets:
          target === undefined || event.ended?.notRestarted !== undefined
            ? state.restartTargets
            : [...state.restartTargets, target].slice(-KEPT_RESTART_TARGETS),
        answering:
          request === undefined || carrier === undefined
            ? state.answering
            : {
                ...state.answering,
                [carrier]: { ...request, answers: request.answers + 1 },
              },
      };
    }
    case "VaultRestartFailed":
      return { ...state, restartTargets: forgetRestartTarget(state, event.requestId) };
    case "RequestReopened": {
      const answered = Object.values(state.answering).find((open) => open.id === event.requestId);
      return {
        ...state,
        restartTargets: forgetRestartTarget(state, event.requestId),
        requests: {
          ...state.requests,
          [event.requestId]: {
            ...answered,
            id: event.requestId,
            runId: event.runId,
            key: event.key,
            answerable: true,
            principal: event.principal,
            answers: event.answers,
            reopenedAt: event.seq,
          },
        },
        answering: Object.fromEntries(
          Object.entries(state.answering).filter(([, open]) => open.id !== event.requestId),
        ),
      };
    }
    case "RequestClosed": {
      const request = state.requests[event.requestId];
      const asking = request === undefined ? undefined : state.runs[request.runId];
      // A question asked by message, dismissed while the turn that asked lives on this session:
      // that turn still sleeps, waiting for input.
      const sleeps =
        event.state === "dismissed" &&
        request?.dismissible === true &&
        asking !== undefined &&
        (asking.state === "running" || asking.state === "waiting") &&
        asking.sessionId !== null &&
        asking.sessionId === state.session?.id;
      const closed = sleeps
        ? withRun(state, asking.id, (run) => ({ ...run, awaitsMessage: true }))
        : state;
      return {
        ...closed,
        requests: without(state.requests, event.requestId),
        answering: Object.fromEntries(
          Object.entries(state.answering).filter(([, open]) => open.id !== event.requestId),
        ),
      };
    }
    case "SessionOpened":
      return {
        ...state,
        session: {
          generation: state.threadGeneration,
          id: event.sessionId,
          driver: event.driver,
          requestedModel: event.requestedModel,
          instanceId: event.instanceId ?? null,
          model: event.model,
          options: event.options ?? null,
          runtimeMode: event.runtimeMode ?? null,
          ...(event.login === undefined ? {} : { login: event.login }),
          nativeRef: event.nativeRef,
          capabilities: event.capabilities,
          closeAttempts: 0,
        },
        lastNativeRef: event.nativeRef ?? state.lastNativeRef,
        rotatingFrom: null,
        rotation: null,
        brief:
          event.brief === undefined
            ? (state.brief ?? null)
            : event.brief === "" && !state.recovery
              ? null
              : { text: event.brief },
      };
    case "BriefGiven":
      return withRun({ ...state, brief: null, recovery: null }, event.runId, (run) => ({
        ...run,
        briefed: true,
        ...(state.recovery ? { recoveredHistory: state.recovery } : {}),
      }));
    case "SessionClosed":
      return {
        ...state,
        session: state.session?.id === event.sessionId ? null : state.session,
        // Its agent is gone, and nothing it finished reaches a turn now.
        reportsDue: state.session?.id === event.sessionId ? [] : state.reportsDue,
        closing: state.closing?.sessionId === event.sessionId ? null : state.closing,
        // A session replaced (a model switch, a setting, a rotation) hands its place to the next one.
        rotatingFrom:
          REPLACING_CLOSES.has(event.reason) || state.rotation != null
            ? event.sessionId
            : state.rotatingFrom,
      };
    case "SessionToolsReplaced":
      return state.session?.id === event.sessionId
        ? { ...state, session: { ...state.session, toolsStale: true } }
        : state;
    case "SessionRotated":
      // A fresh session opens on a thread of its own: the provider's saved one stays behind, and
      // so does how full its context was.
      return {
        ...state,
        rotation: { reason: event.reason, fresh: event.fresh, seed: event.seed },
        threadGeneration: event.fresh ? state.threadGeneration + 1 : state.threadGeneration,
        context: event.fresh ? null : state.context,
        // Read loosely: a snapshot from before the session's task was kept carries none.
        sessionTask: event.fresh ? null : (state.sessionTask ?? null),
        ...(event.reason === "task" && state.recovery ? { brief: null, recovery: null } : {}),
      };
    case "AgentAssigned": {
      // The agent's own model, none included: null runs its driver's default. Another instance or
      // driver cannot resume this one's native session: the next session starts on a new thread,
      // whose context the old thread's reading says nothing of.
      const newThread =
        event.keepsThread !== true &&
        state.agent !== null &&
        (state.agent.instanceId !== event.agent.instanceId ||
          state.agent.driver !== event.agent.driver);
      return {
        ...state,
        lastWordSeq:
          state.agent?.instanceId === event.agent.instanceId &&
          state.agent.driver === event.agent.driver
            ? state.lastWordSeq
            : 0,
        agent: event.agent,
        model: event.agent.model,
        brief: event.brief === true ? "due" : (state.brief ?? null),
        threadGeneration: newThread ? state.threadGeneration + 1 : state.threadGeneration,
        context: newThread ? null : state.context,
      };
    }
    case "ModelSwitched":
      return {
        ...state,
        model: event.model,
        agent:
          state.agent === null
            ? null
            : {
                ...state.agent,
                model: event.model,
                ...(event.options === undefined ? {} : { options: event.options }),
              },
      };
    case "RuntimeModeSet":
      return {
        ...state,
        runtimeMode: event.runtimeMode,
        runs: Object.fromEntries(
          Object.entries(state.runs).map(([id, run]) => [
            id,
            afterModeSet(state, run, run.principal, event.by),
          ]),
        ),
        items: Object.fromEntries(
          Object.entries(state.items).map(([id, item]) => [
            id,
            item.by.kind === "person"
              ? afterModeSet(state, item, item.by.principal, event.by)
              : item,
          ]),
        ),
      };
    case "ConversationArchived":
      return {
        ...state,
        archived: true,
        archive: { by: event.by, at: event.at },
        lastWordSeq: 0,
      };
    case "ConversationUnarchived":
      return {
        ...state,
        archived: false,
        leases: state.leases.map((bound) => {
          const { kept: _, ...lease } = bound.lease;
          return { ...bound, lease };
        }),
      };
    case "MateAnswerHeard":
      return { ...state, ...answerHeard(state, event.messageId) };
    case "LeaseBound": {
      const kept = state.leases.filter(({ lease }) => lease.alias !== event.lease.alias);
      return { ...state, leases: [...kept, { lease: event.lease, taskId: event.taskId ?? null }] };
    }
    case "LeaseUnbound":
      return state.leases.some(({ lease }) => lease.alias === event.alias)
        ? { ...state, leases: state.leases.filter(({ lease }) => lease.alias !== event.alias) }
        : state;
    case "LeaseReleaseSettled": {
      // A release that went unbinds the conversation by its own `LeaseUnbound`; one withdrawn, or
      // answered after the conversation came back, says nothing of the copy.
      if (!state.archived || event.result.outcome === "released") return state;
      if (event.result.outcome === "withdrawn") return state;
      const kept = keptOf(event.result, event.alias);
      return {
        ...state,
        leases: state.leases.map((bound) =>
          bound.lease.alias === event.alias && bound.lease.acquiredAt === event.acquiredAt
            ? { ...bound, lease: { ...bound.lease, kept } }
            : bound,
        ),
      };
    }
    case "EffectRequested": {
      const counted =
        event.kind === "session.open"
          ? withRun(state, event.runId, (run) => ({
              ...run,
              sessionOpenAttempts: run.sessionOpenAttempts + 1,
            }))
          : event.kind === "provider.send"
            ? withRun(state, event.runId, (run) => ({ ...run, sendAttempts: run.sendAttempts + 1 }))
            : event.kind === "run.prepare"
              ? withRun(state, event.runId, (run) => ({
                  ...run,
                  prepare: "asked",
                  // The ask's payload read the same agent in the same step (`askAdmission`).
                  preparedFor: state.agent?.instanceId ?? null,
                  prepareAsks: run.prepareAsks + 1,
                }))
              : event.kind === "session.close" && state.session !== null
                ? {
                    ...state,
                    session: { ...state.session, closeAttempts: state.session.closeAttempts + 1 },
                  }
                : state;
      return {
        ...counted,
        effects: {
          ...counted.effects,
          [event.effectId]: {
            id: event.effectId,
            kind: event.kind,
            runId: event.runId,
            ...(event.leaseRelease === undefined ? {} : { leaseRelease: event.leaseRelease }),
            ...(event.wakes === undefined ? {} : { wakes: event.wakes }),
          },
        },
      };
    }
    case "EffectOutcomeRecorded": {
      const effect = state.effects[event.effectId];
      // The session opened for a run is the one it goes on: its login was asked again as it opened.
      const openedOn =
        effect?.kind === "session.open" && event.outcome.kind === "ok"
          ? (event.outcome.value as SessionOpenedValue | undefined)?.login
          : undefined;
      const prepared =
        effect?.kind === "run.prepare"
          ? withRun(state, effect.runId, (run) => {
              const answer =
                event.outcome.kind === "ok"
                  ? (event.outcome.value as RunPreparedValue | undefined)
                  : undefined;
              const { where: _previous, login: _earlier, ...rest } = run;
              // Taken words are gone from their store: a run asked again keeps the earlier ones.
              const refused = [...(run.refused ?? []), ...(answer?.refused ?? [])];
              return {
                ...rest,
                // Back in the queue, it is asked again when its turn comes.
                prepare: run.state === "queued" ? "none" : "done",
                ...(answer?.where === undefined ? {} : { where: answer.where }),
                ...(answer?.login === undefined ? {} : { login: answer.login }),
                ...(refused.length === 0 ? {} : { refused }),
              };
            })
          : openedOn !== undefined
            ? withRun(state, effect!.runId, (run) => ({ ...run, login: openedOn }))
            : state;
      return {
        ...prepared,
        effects: without(prepared.effects, event.effectId),
        // An answer whose call failed stays until the step reopens or closes its request, which
        // rebuilds the open request from it.
        answering:
          event.outcome.kind === "ok"
            ? without(prepared.answering, event.effectId)
            : prepared.answering,
        closing: prepared.closing?.effectId === event.effectId ? null : prepared.closing,
      };
    }
    case "SessionClosing":
      return {
        ...state,
        closing: { sessionId: event.sessionId, reason: event.reason, effectId: event.effectId },
      };
    case "WakeArmed":
      return {
        ...state,
        pausedUntil: event.kind === "usage-resume" ? event.dueAt : state.pausedUntil,
        usageProbeMs:
          event.kind === "usage-probe" && event.dueAt !== HELD_FOR_SEND
            ? event.dueAt - event.at
            : state.usageProbeMs,
        wakes: {
          ...state.wakes,
          [event.wakeId]: {
            id: event.wakeId,
            ...(event.lostRuns === undefined ? {} : { lostRuns: event.lostRuns }),
            kind: event.kind,
            dueAt: event.dueAt,
            cron: event.cron,
            principal: event.principal,
            joins: event.joins,
            text: event.text,
            ...(event.about === undefined ? {} : { about: event.about }),
            armedSeq: event.seq,
          },
        },
      };
    case "WakeFired": {
      const wake = state.wakes[event.wakeId];
      return {
        ...state,
        wakes: without(state.wakes, event.wakeId),
        firedWake:
          wake === undefined
            ? null
            : { id: wake.id, joins: wake.joins, kind: wake.kind, seq: event.seq },
        usageLimit: isUsageWake(wake?.kind) ? null : state.usageLimit,
        pausedUntil: isUsageWake(wake?.kind) ? null : state.pausedUntil,
        // The agent's own turn never came for what it finished: nothing waits for it now.
        reportsDue: wake?.kind === "agent-turn-due" ? [] : state.reportsDue,
      };
    }
    case "WakeCancelled":
      return { ...state, wakes: without(state.wakes, event.wakeId) };
    case "ReportsTaken":
      return { ...state, reportsDue: [] };
    case "ReportDue":
      return { ...state, reportsDue: [...state.reportsDue, event.runId] };
    case "HistoryImportStarted":
      return { ...state, nextRunOrdinal: Math.max(state.nextRunOrdinal, event.runs + 1) };
    // The earlier record is the projections' alone: the rules never act on it. Only how it was left
    // stays, for the words a conversation opens with.
    case "HistoryBatchImported":
    case "HistoryImportEnded":
    case "RequestImported":
      return state;
    case "RunImported": {
      const { runId: id, ordinal, trigger, principal, end, endedAt } = event;
      const { run = null, answer = null } = state.importedEnd ?? {};
      return {
        ...state,
        importedEnd: {
          run:
            run !== null && run.ordinal > ordinal
              ? run
              : { id, ordinal, trigger, principal, end, endedAt },
          answer,
        },
      };
    }
    case "ItemImported": {
      const { run = null, answer = null } = state.importedEnd ?? {};
      const { body } = event;
      return {
        ...state,
        importedEnd: {
          run,
          answer:
            body.kind === "note" && event.by.kind === "mate"
              ? { runId: event.runId, text: answerPreview(body.text) }
              : answer,
        },
      };
    }
    case "UsagePauseLifted":
      return { ...state, pausedUntil: null, usageLimit: null };
    case "QueueHeld":
      return { ...state, heldBy: event.by };
  }
};

/** If the provider gives no reset time, the queue waits for a probe or an early release. */
const pauseAfter = (end: RunEnd, current: number | "unknown" | null) =>
  end.kind === "usage-limit" ? (end.resetsAt ?? "unknown") : current;

/** Firing a usage wake lifts the pause. Cancelling one can leave a replacement pending. */
export const isUsageWake = (kind: string | undefined): boolean =>
  kind === "usage-resume" || kind === "usage-probe";

/** Folds events onto a state: rehydration's tail fold, and a full fold from the start. */
export const fold = (
  state: ConversationState,
  events: Iterable<EngineEvent>,
): ConversationState => {
  let next = state;
  for (const event of events) next = evolve(next, event);
  return next;
};
