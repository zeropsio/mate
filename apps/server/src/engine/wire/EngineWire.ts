/**
 * The engine's conversation wire, server side: what `registerEngineRpc` serves.
 *
 * A subscription attaches to the conversation's committed events and to the live plane first,
 * then sends a window snapshot (or, from a cursor in the same sequence space, only what changed
 * since), then `synchronized`, then each commit's changed records and the live text as it streams.
 * Changes are state-based: whole records by `rev`, read after the commit, so a burst that lands
 * while the client is slow goes as one frame. Streamed text is keyed by item (the live plane names
 * it by the driver's key; the record's `ItemOpened` joins the two) and settled when the item's
 * boundary record is sent. Calls enter the conversation's actor as the person, under the client's
 * command id, so a retry answers with the stored receipt.
 *
 * @module engine/wire/EngineWire
 */
import * as Cause from "effect/Cause";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as DateTime from "effect/DateTime";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import {
  type EngineSettleInput,
  type EngineSettleResult,
  ConversationHeader,
  ENGINE_WIRE_BUDGETS,
  EngineWireError,
  MATE_ENGINE_PROTOCOLS,
  type ChatAttachment,
  type ChatFileAttachment,
  type ChatImageAttachment,
  type ConversationId,
  type EngineAnswerInput,
  type EngineDismissInput,
  type EngineCallResult,
  type EngineConversationFrame,
  type EngineDetail,
  type EnginePage,
  type EngineReadDetailInput,
  type EngineReadEarlierInput,
  type EngineReadRunInput,
  type EngineReceiptInput,
  type EngineRecordPageHeightInput,
  type EngineRecordPageHeightResult,
  type EngineReceiptResult,
  type EngineRowsFrame,
  type EngineSendInput,
  type ItemFrom,
  type EngineSteerInput,
  type EngineSwitchModelInput,
  type EngineSetArchivedInput,
  type EngineSetRuntimeModeInput,
  type EngineAssignAgentInput,
  type EnginePrepareSessionInput,
  type EngineStopInput,
  type EngineContinueInput,
  type EngineSubscribeInput,
  type EngineSubscribeRowsInput,
  type EngineUnserved,
  type EngineWindow,
  type Item,
  type ItemId,
  type KnownEngineEvent,
  type Principal,
} from "@t3tools/contracts";

import { messageKey } from "@t3tools/shared/engineItems";
import { receiptsOf, requestKeyOf } from "../store/receipts.ts";
import { ProviderService } from "../../provider/Services/ProviderService.ts";
import { standsOf } from "../read/stands.ts";
import { atHead } from "../read/atHead.ts";
import { Conversations } from "../Conversations.ts";
import type { Command } from "../domain/command.ts";
import { agentOwes } from "../domain/decide.sessions.ts";
import { type ConversationState, lastEndedRun, noticeOf, returnedWords } from "../domain/state.ts";
import { LiveBus, type LiveFrame } from "../LiveBus.ts";
import { conversationRowOf } from "../read/conversationRow.ts";
import { runStatusOf } from "../read/runState.ts";
import { waitsOf } from "../read/waits.ts";
import { readConversationView, type ConversationView } from "../read/conversationView.ts";
import { makeHeldConversations, type HeldConversations } from "../read/heldConversations.ts";
import {
  factsItem,
  bytesOf,
  changesFrames,
  fitRecords,
  fitWindowText,
  liveFrames,
  sliceUtf8,
  wholeOutcomeResults,
} from "./budget.ts";
import { makeRecords } from "./records.ts";
import {
  type FinishedRun,
  makeSentRuns,
  sentItem,
  sentRequest,
  sentRun,
  type SentItem,
  type SentRecord,
  type SentRun,
} from "./sentRuns.ts";
import {
  decodeSentCards,
  encodeSentHeader,
  type SentCards,
  SentWindow,
  type ServedConversationFrame,
} from "./sentWindow.ts";
import { WindowPins, WorkWhere, type MessagePictures } from "../ports.ts";

/** Who calls, and the revision their records carry: the Mate's environment and start epoch. */
export interface WireCaller {
  readonly subject: string;
  readonly environmentId: string;
  readonly epoch: number;
}

export interface EngineWireShape {
  /** Archived conversations and their archive times, read entirely from engine records. */
  readonly readArchived: (protocol: number) => Effect.Effect<
    ReadonlyArray<{
      readonly archivedAt: string;
      readonly view: ConversationView;
    }>,
    EngineWireError
  >;
  readonly subscribe: (
    input: EngineSubscribeInput,
    caller: WireCaller,
  ) => Stream.Stream<ServedConversationFrame, EngineWireError>;
  readonly subscribeRows: (
    input: EngineSubscribeRowsInput,
    caller: WireCaller,
  ) => Stream.Stream<EngineRowsFrame, EngineWireError>;
  readonly readEarlier: (
    input: EngineReadEarlierInput,
  ) => Effect.Effect<EnginePage, EngineWireError>;
  readonly readRun: (input: EngineReadRunInput) => Effect.Effect<EnginePage, EngineWireError>;
  readonly readDetail: (
    input: EngineReadDetailInput,
  ) => Effect.Effect<EngineDetail, EngineWireError>;
  readonly settle: (
    input: EngineSettleInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineSettleResult, EngineWireError>;
  readonly receipt: (
    input: EngineReceiptInput,
  ) => Effect.Effect<EngineReceiptResult, EngineWireError>;
  /** A height a client laid a published page out at, kept so a later view paints at it. */
  readonly recordPageHeight: (
    input: EngineRecordPageHeightInput,
  ) => Effect.Effect<EngineRecordPageHeightResult, EngineWireError>;
  readonly send: (
    input: EngineSendInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly stop: (
    input: EngineStopInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly continue: (
    input: EngineContinueInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly answer: (
    input: EngineAnswerInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly dismiss: (
    input: EngineDismissInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly steer: (
    input: EngineSteerInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly switchModel: (
    input: EngineSwitchModelInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly setArchived: (
    input: EngineSetArchivedInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly setRuntimeMode: (
    input: EngineSetRuntimeModeInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly assignAgent: (
    input: EngineAssignAgentInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
  readonly prepareSession: (
    input: EnginePrepareSessionInput,
    caller: WireCaller,
  ) => Effect.Effect<EngineCallResult, EngineWireError>;
}

// ── unserved ────────────────────────────────────────────────────────────────────────────────

/** What a client hears when it speaks a protocol newer than this Mate's. */
/**
 * One conversation subscription's open on the Mate, from its subscribe to its `synchronized`: the
 * Mate's share of a conversation open the web times (`docs/operations/observability.md`).
 */
export const OPEN_SPAN = "engine.open";

const traceOpen = Effect.fnUntraced(function* (
  conversation: string,
  startTime: bigint,
  attributes: Readonly<Record<string, string>>,
) {
  const tracer = yield* Effect.tracer;
  const endTime = yield* Clock.currentTimeNanos;
  yield* Effect.sync(() => {
    const span = tracer.span({
      name: OPEN_SPAN,
      parent: Option.none(),
      annotations: Context.empty(),
      links: [],
      startTime,
      kind: "internal",
      root: true,
      sampled: true,
    });
    span.attribute("conversation.id", conversation);
    for (const [key, value] of Object.entries(attributes)) span.attribute(key, value);
    span.end(endTime, Exit.void);
  });
});

export const MATE_TOO_OLD = "This Mate is older than this app. Update the Mate to talk to it here.";
/**
 * What a client hears when it speaks a protocol older than this Mate serves. Only an engine reader
 * (the web and desktop, which load the hosted client) speaks the wire, and a reload fixes it.
 */
export const APP_TOO_OLD =
  "This Mate speaks a newer conversation protocol. Reload or update this app to keep talking to it.";

const unserved = (reason: EngineUnserved["reason"], message: string): EngineUnserved => ({
  type: "unserved",
  reason,
  protocols: reason === "protocol" ? [...MATE_ENGINE_PROTOCOLS] : [],
  message,
});

/** The protocol a client speaks, unless this server cannot serve it: then where it is routed. */
export const protocolRefusal = (protocol: number): EngineUnserved | undefined => {
  if (MATE_ENGINE_PROTOCOLS.includes(protocol)) return undefined;
  return unserved(
    "protocol",
    protocol > Math.max(...MATE_ENGINE_PROTOCOLS) ? MATE_TOO_OLD : APP_TOO_OLD,
  );
};

// ── served ──────────────────────────────────────────────────────────────────────────────────

export interface EngineWireOptions {
  /** How a call's pictures are claimed for its conversation; none passes them as they came. */
  readonly pictures?: MessagePictures["Service"];
  /** How long a subscription gathers commits and deltas before it sends them (default 50 ms). */
  readonly coalesce?: Duration.Input;
  /** Records a resume carries at most; past it the subscriber is reset. */
  readonly resumeRecords?: number;
  readonly snapshotBytes?: number;
  readonly changesBytes?: number;
  /** The engine's held conversation list; none holds one of the wire's own. */
  readonly listed?: HeldConversations;
}

const UNREADABLE = "The Mate engine could not read this conversation now. Try again.";
/** Why the wire refuses a person's message in a crewmate's chat. */
export const CREWMATE_SENDS = "A crewmate's chat takes messages through its crew.";

const UNTAKEN = "The Mate engine could not take this now. Try again.";

const wireError = (message: string) => (cause: unknown) =>
  Effect.logWarning(`Mate engine wire: ${message}`, cause).pipe(
    Effect.andThen(Effect.fail(new EngineWireError({ message }))),
  );

/**
 * A context that did not fit its bound arrives as `null`: the person's words go without it, never
 * refused for it, and the log says what the agent was not told.
 */
const unfitContext = (input: {
  readonly conversationId: string;
  readonly commandId: string;
  readonly context?: ReadonlyArray<string> | null;
}) =>
  input.context === null
    ? Effect.logWarning(
        "Mate engine wire: a message's context did not fit; its words go without it",
        { conversationId: input.conversationId, commandId: input.commandId },
      )
    : Effect.void;

const person = (caller: WireCaller): Principal => ({ kind: "person", subject: caller.subject });

/**
 * Where a person's send came from, as the person item keeps it (`ItemFrom`): a task they took from
 * the Board is its brief, drawn as its card with the brief as what its asker wrote (the putter saw
 * and put it), and the conversation the task's from then on; a press on a page, a Board toggle or a
 * Draft's card aims it; else they typed it. A client names only these: a Mate's message or a word on
 * a task never comes over the wire.
 */
export const sendFrom = (
  input: Pick<EngineSendInput, "text" | "fromPanel" | "forBoard" | "fromCall" | "about" | "taken">,
): ItemFrom => {
  if (input.taken !== undefined)
    return {
      kind: "task",
      taskId: input.taken.taskId,
      source: input.taken.source,
      ask: input.text,
    };
  if (
    input.fromPanel !== true &&
    input.forBoard !== true &&
    input.fromCall !== true &&
    input.about === undefined
  )
    return { kind: "person" };
  return {
    kind: "aimed",
    ...(input.fromPanel === true ? { panel: true as const } : {}),
    ...(input.forBoard === true ? { board: true as const } : {}),
    ...(input.fromCall === true ? { call: true as const } : {}),
    ...(input.about === undefined ? {} : { about: input.about }),
  };
};
/** A header as text: a subscriber is sent it again only when this changes. */
const headerJson = Schema.encodeSync(Schema.fromJsonString(ConversationHeader));

/** The messages whose words wait for their author's composer, wherever their run is. */
const returnedItems = (state: ConversationState): ReadonlyArray<ItemId> =>
  Object.values(state.runs).flatMap((run) =>
    run.trigger.kind === "person" && returnedWords(run) ? [run.trigger.itemId] : [],
  );

export const headerOf = (state: ConversationState, now?: number): ConversationHeader => {
  const activeRun = state.activeRunId === null ? null : (state.runs[state.activeRunId] ?? null);
  const lastEnded = lastEndedRun(state);
  const by = lastEnded?.principal;
  const notice = by?.kind === "mate" ? noticeOf(state, by.messageId)?.item : undefined;
  return {
    conversationId: state.conversationId,
    stands: standsOf(state, now),
    runStatus: runStatusOf({ activeRun, lastEnded, settled: notice?.settled !== undefined }),
    activeRunId: state.activeRunId,
    latestRunId: (activeRun ?? lastEnded)?.id ?? null,
    agent: state.agent,
    archived: state.archived,
    model: state.model,
    session:
      state.session === null
        ? null
        : {
            driver: state.session.driver,
            model: state.session.model,
            steer:
              state.session.capabilities.steer &&
              (activeRun?.state === "running" || activeRun?.state === "waiting"),
            steerAttachments: state.session.capabilities.steerAttachments === true,
            steerTaken: state.session.capabilities.steerTaken === true,
          },
    waits: waitsOf(state),
    pausedUntil: state.pausedUntil,
    queued: state.queue.length,
    ...(state.runtimeMode === null ? {} : { runtimeMode: state.runtimeMode }),
    ...(state.interactionMode === null ? {} : { interactionMode: state.interactionMode }),
  };
};

type Inbox =
  | { readonly _tag: "event"; readonly event: KnownEngineEvent }
  | { readonly _tag: "live"; readonly frame: LiveFrame }
  | { readonly _tag: "failed"; readonly cause: unknown };

/** Inputs a subscription holds while its client reads the frames before them. */
const INBOX = 1024;
/** Streamed text the live plane named by a key no committed item has yet. */
const PENDING_KEYS = 8;
/** Keys of items whose boundary was sent: their late deltas are dropped. */
const SETTLED_KEYS = 512;

export const makeEngineWire = (options: EngineWireOptions = {}) =>
  Effect.gen(function* () {
    const conversations = yield* Conversations;
    const live = yield* LiveBus;
    const sql = yield* SqlClient.SqlClient;
    const records = yield* makeRecords;
    const sentRuns = yield* makeSentRuns(records);
    const coalesce = Duration.fromInputUnsafe(options.coalesce ?? "50 millis");
    const resumeRecords = options.resumeRecords ?? ENGINE_WIRE_BUDGETS.resumeRecords;
    const snapshotBytes = options.snapshotBytes ?? ENGINE_WIRE_BUDGETS.snapshotBytes;
    const changesBytes = options.changesBytes ?? ENGINE_WIRE_BUDGETS.changesBytes;
    const providers = yield* Effect.serviceOption(ProviderService);
    const pins = yield* Effect.serviceOption(WindowPins);
    const workWhere = yield* Effect.serviceOption(WorkWhere);

    /** An instance's driver and the key its sessions resume by; null when this Mate has none. */
    const instanceOf = (instanceId: string) =>
      Option.match(providers, {
        onNone: () => Effect.succeed(null),
        onSome: (provider) =>
          provider.getInstanceInfo(instanceId as never).pipe(
            Effect.map((info) => ({
              driver: String(info.driverKind),
              continuationKey: info.continuationIdentity.continuationKey,
            })),
            Effect.orElseSucceed(() => null),
          ),
      });
    /**
     * A person's pick of an agent as the engine takes it: its driver, and whether its sessions
     * resume the current agent's; refused for an instance this Mate has not set up.
     */
    const agentPick = (
      conversationId: EngineAssignAgentInput["conversationId"],
      asked: Pick<EngineAssignAgentInput, "instanceId" | "model" | "options">,
    ) =>
      Effect.gen(function* () {
        const next = yield* instanceOf(asked.instanceId);
        if (next === null) {
          return {
            _tag: "Rejected",
            rejection: {
              reason: "unknown",
              detail: `This Mate has no agent '${asked.instanceId}' set up.`,
            },
          } as const;
        }
        const current = yield* conversations
          .state(conversationId)
          .pipe(Effect.map((state) => state.agent));
        const was =
          current === null || current.instanceId === asked.instanceId
            ? null
            : yield* instanceOf(current.instanceId);
        return {
          _tag: "Pick",
          pick: {
            instanceId: asked.instanceId,
            driver: next.driver,
            model: asked.model,
            ...(asked.options === undefined ? {} : { options: asked.options }),
            resumes:
              was !== null &&
              was.driver === next.driver &&
              was.continuationKey === next.continuationKey,
          },
        } as const;
      });
    /**
     * A message's settings as the engine takes them (`EngineSendInput.settings`): its agent pick
     * resolved, a mode this engine does not know left out; the message goes with them in one step.
     */
    const withSettings = <E, R>(
      conversationId: EngineAssignAgentInput["conversationId"],
      asked: EngineSendInput["settings"],
      then: (settings: {
        readonly settings?: NonNullable<Extract<Command, { _tag: "Send" }>["settings"]>;
      }) => Effect.Effect<EngineCallResult, E, R>,
    ) =>
      Effect.gen(function* () {
        if (asked === undefined) return yield* then({});
        const runtimeMode =
          asked.runtimeMode === undefined || asked.runtimeMode === "unknown"
            ? {}
            : { runtimeMode: asked.runtimeMode };
        if (asked.on === undefined) return yield* then({ settings: runtimeMode });
        const on = yield* agentPick(conversationId, asked.on).pipe(
          Effect.catch(wireError(UNTAKEN)),
        );
        if (on._tag === "Rejected") return on satisfies EngineCallResult;
        return yield* then({ settings: { on: on.pick, ...runtimeMode } });
      });

    /**
     * What the closed cards of these finished runs draw (`RunSummary.cards`), the newest run first,
     * within `cardsBytes` and the `room` left where they are sent; one they do not fit says
     * `more`, and the client reads it. `sentOf`: the run of each item sent beside them.
     */
    const closedCards = (
      done: ReadonlyArray<FinishedRun>,
      sentOf: ReadonlyArray<string | null>,
      room: number,
      cardsOf: Effect.Success<ReturnType<typeof sentRuns.open>>["cardsOf"],
    ) =>
      Effect.gen(function* () {
        const of = new Map<string, SentCards>();
        let left = Math.min(ENGINE_WIRE_BUDGETS.cardsBytes, room);
        let bytes = 0;
        const sent = new Map<string, number>();
        for (const runId of sentOf) if (runId !== null) sent.set(runId, (sent.get(runId) ?? 0) + 1);
        // A job still going brings its run's call along: a run sent whole wants no card.
        const whole = (run: FinishedRun) =>
          (sent.get(run.id) ?? 0) >=
          (run.sent as { readonly summary: { readonly items: number } }).summary.items;
        for (const run of done
          .filter((run) => run.wantsCards && !whole(run))
          .sort((a, b) => b.ordinal - a.ordinal)) {
          // Too little left for a call's record: the runs after it are read on their own.
          const read =
            left < ENGINE_WIRE_BUDGETS.itemBytes
              ? { cards: { items: [], more: true }, bytes: 0 }
              : yield* cardsOf(run, left);
          if (read === undefined) continue;
          left -= read.bytes;
          bytes += ',"cards":'.length + (read.bytes || bytesOf(read.cards));
          of.set(run.id, read.cards);
        }
        return { of, bytes };
      });

    /**
     * The window an opening sends, within its budget: fewer older groups, then a shorter live
     * tail, then shorter words of its messages, which the client reads whole. Its finished runs are read as they were encoded once (`sentRuns.ts`), the rest once
     * and narrowed in memory (`windowsOf`), each record cut, encoded and counted once.
     *
     * Each finished run whose closed card draws a result the window does not carry comes with that
     * card's facts, as far as the window's own budget leaves room (`closedCards`).
     */
    const readWindow = (
      records: Effect.Success<typeof makeRecords>,
      sentRuns: Effect.Success<ReturnType<typeof makeSentRuns>>,
      pinned: ReadonlyArray<string>,
      conversation: ConversationId,
      top: ConversationHeader,
      groupsAsked: number,
      head: number,
      epoch: number,
      origin: string,
    ) =>
      Effect.gen(function* () {
        const all = yield* records.groups(conversation);
        let count = Math.min(Math.max(1, groupsAsked), ENGINE_WIRE_BUDGETS.earlierGroupsMax);
        const widest = records.pickGroups(all, count);
        const { runs: finished, cardsOf } = yield* sentRuns.open(conversation, widest.groups);
        const narrow = yield* records.windowsOf(conversation, widest.runIds, pinned, [
          ...finished.values(),
        ]);
        const moving = narrow(widest.runIds, widest.window);
        const runs = new Map<string, SentRun>(finished);
        for (const run of moving.runs) runs.set(run.id, yield* sentRun(run));
        const items = new Map<string, SentItem>();
        for (const item of moving.items)
          items.set(item.id, yield* sentItem(item, moving.membershipOf(item)));
        const requests = new Map<string, SentRecord>();
        for (const request of moving.requests)
          requests.set(request.id, yield* sentRequest(request));
        const base = {
          type: "snapshot" as const,
          protocol: Math.max(...MATE_ENGINE_PROTOCOLS),
          epoch,
          origin,
          head,
          header: yield* encodeSentHeader(top),
        };
        const bySeq = (a: SentRecord, b: SentRecord) => a.seq - b.seq;
        for (;;) {
          const picked = records.pickGroups(all, count);
          const window = narrow(picked.runIds, picked.window);
          const done = picked.runIds.flatMap((id) => finished.get(id) ?? []);
          // A finished run's own records come with it; a job, an ask still open or a pinned card
          // of one is among the rest too, and counts once.
          const heldItems = new Map(
            done.flatMap((run) => run.items).map((item) => [item.id, item]),
          );
          for (const { id } of window.items)
            if (!heldItems.has(id)) heldItems.set(id, items.get(id)!);
          const list = {
            runs: [...done, ...window.runs.map((run) => runs.get(run.id)!)].sort(
              (a, b) => a.ordinal - b.ordinal,
            ),
            items: [...heldItems.values()].sort(bySeq),
            requests: [
              ...done.flatMap((run) => run.requests),
              ...window.requests.map((request) => requests.get(request.id)!),
            ].sort(bySeq),
          };
          const frame = { ...base, window: window.window };
          const listed = (records: ReadonlyArray<SentRecord>) =>
            records.reduce((sum, { bytes }) => sum + bytes, Math.max(0, records.length - 1));
          let bytes =
            bytesOf({ ...frame, runs: [], items: [], requests: [] }) +
            listed(list.runs) +
            listed(list.items) +
            listed(list.requests);
          if (bytes > snapshotBytes && count > 1) {
            count -= 1;
            continue;
          }
          // If the newest group alone exceeds the budget, drop its oldest work first.
          while (bytes > snapshotBytes) {
            const index = list.items.findIndex((item) => !item.stays);
            if (index === -1) break;
            bytes -= list.items[index]!.bytes + (list.items.length > 1 ? 1 : 0);
            list.items.splice(index, 1);
          }
          const cards = yield* closedCards(
            done,
            list.items.map(({ sent }) => (sent as { readonly runId: string | null }).runId),
            snapshotBytes - bytes,
            cardsOf,
          );
          bytes += cards.bytes;
          return new SentWindow({
            ...frame,
            runs: list.runs.map(({ id, sent }) => {
              const card = cards.of.get(id);
              return card === undefined
                ? sent
                : { ...sent, summary: { ...(sent as { summary: object }).summary, cards: card } };
            }),
            items: fitWindowText(
              list.items.map(({ sent }) => sent as Item),
              snapshotBytes - bytes,
            ),
            requests: list.requests.map(({ sent }) => sent),
          });
        }
      });

    const pageOf = <E>(
      read: (count: number) => Effect.Effect<
        {
          readonly records: Parameters<typeof fitRecords>[0];
          readonly window: EngineWindow;
          readonly more: boolean;
        },
        E
      >,
      count: number,
      budget: number,
      /** What the page takes of the room its budget leaves, from its records as they were read. */
      widen?: (
        page: Extract<EnginePage, { readonly _tag: "Page" }>,
        raw: Parameters<typeof fitRecords>[0],
        room: number,
      ) => Effect.Effect<EnginePage, E>,
    ) =>
      Effect.gen(function* () {
        let n = count;
        for (;;) {
          const got = yield* read(n);
          const page: Extract<EnginePage, { readonly _tag: "Page" }> = {
            _tag: "Page",
            ...fitRecords(got.records),
            window: got.window,
            more: got.more,
          };
          const bytes = bytesOf(page);
          if (bytes <= budget || n <= 1)
            return widen === undefined ? page : yield* widen(page, got.records, budget - bytes);
          n = Math.max(1, Math.floor(n / 2));
        }
      }).pipe(Effect.catch(wireError(UNREADABLE)));

    const subscribe: EngineWireShape["subscribe"] = (input, caller) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Stream.make(refused);
      const conversation = input.conversationId;
      const epoch = caller.epoch;
      return Stream.unwrap(
        Effect.gen(function* () {
          const subscribedAt = yield* Clock.currentTimeNanos;
          // Bounded: a subscriber that stops reading holds the live plane back, which drops it
          // frames and says so (Gap); it is then opened again with the text so far.
          const inbox = yield* Queue.bounded<Inbox>(INBOX);
          // Attach first: whatever commits or streams from here on reaches the inbox.
          const attachedAt = yield* records.head(conversation);
          yield* conversations.subscribe(conversation, attachedAt).pipe(
            Stream.runForEach((event) =>
              event._tag === "Unknown" ? Effect.void : Queue.offer(inbox, { _tag: "event", event }),
            ),
            Effect.catch((cause) => Queue.offer(inbox, { _tag: "failed", cause })),
            Effect.forkScoped,
          );
          // The live plane, subscribed again whenever this subscriber fell behind it.
          yield* Effect.scoped(
            Effect.flatMap(live.subscribe(conversation), (frames) =>
              Stream.runForEach(frames, (frame) =>
                frame._tag === "Gap" ? Effect.void : Queue.offer(inbox, { _tag: "live", frame }),
              ),
            ),
          ).pipe(Effect.forever, Effect.forkScoped);

          // Open: a resume from the cursor when it can, else a reset and a snapshot.
          const after = input.after;
          // A live crew run's card stays in view until its run ends, wherever its run is.
          const pinned = yield* Effect.cached(
            Option.isSome(pins) ? pins.value.itemsIn(conversation) : Effect.succeed([]),
          );
          const recordsOn = (client: SqlClient.SqlClient) =>
            client === sql
              ? Effect.succeed(records)
              : makeRecords.pipe(Effect.provideService(SqlClient.SqlClient, client));
          const { opening, state, changed, resetReason, head, top } = yield* atHead(
            sql,
            conversations,
            conversation,
            (client, state, _, snapshot) =>
              Effect.gen(function* () {
                const records = yield* recordsOn(client);
                const origin = yield* records.origin;
                const head = state.headSeq;
                const opening: Array<ServedConversationFrame> = [];
                const resetReason =
                  after === undefined
                    ? undefined
                    : after.origin !== origin
                      ? ("origin" as const)
                      : after.epoch > epoch
                        ? ("epoch" as const)
                        : after.seq > head
                          ? ("ahead" as const)
                          : (yield* records.changedCount(conversation, after.seq)) > resumeRecords
                            ? ("gap" as const)
                            : undefined;
                const changed =
                  after !== undefined && resetReason === undefined
                    ? yield* records.changesAtHead(conversation, after.seq)
                    : null;

                const top = headerOf(state, yield* Clock.currentTimeMillis);
                if (after !== undefined && changed !== null) {
                  opening.push(
                    ...changesFrames(
                      { epoch, from: after.seq, to: head, header: top },
                      changed,
                      changesBytes,
                    ),
                  );
                } else {
                  if (resetReason !== undefined)
                    opening.push({ type: "reset", reason: resetReason });
                  opening.push(
                    yield* readWindow(
                      records,
                      snapshot
                        ? yield* makeSentRuns(records, true).pipe(
                            Effect.provideService(SqlClient.SqlClient, client),
                          )
                        : sentRuns,
                      [...(yield* pinned), ...returnedItems(state)],
                      conversation,
                      top,
                      input.groups ?? ENGINE_WIRE_BUDGETS.windowGroups,
                      head,
                      epoch,
                      origin,
                    ),
                  );
                }
                return { opening, state, changed, resetReason, head, top };
              }),
          );
          let cursor = head;
          let lastHeader = headerJson(top);
          // The held reading, or none: a reading the subscriber kept from before (another agent's,
          // from an earlier subscription) is dropped. A resume into a running turn leaves the
          // subscriber's reading to the live plane.
          if (changed === null || state.activeRunId === null) {
            opening.push(
              state.context === null
                ? { type: "context.cleared" }
                : { type: "context", usage: state.context },
            );
          }
          /** The conversation's held reading as last read: its drop is told once, as it happens. */
          let heldContext = state.context;
          opening.push({ type: "synchronized", epoch, head: cursor });
          yield* traceOpen(conversation, subscribedAt, {
            "engine.open.from": changed === null ? "snapshot" : "resume",
            ...(resetReason === undefined ? {} : { "engine.open.reset": resetReason }),
          });

          /** The live plane's keys for the items open: at the opening (`openKeys`), then as told. */
          const keyToItem = new Map<string, ItemId>();
          const itemToKey = new Map<string, string>();
          const openKeys = Effect.gen(function* () {
            for (const row of yield* records.openItemKeys(conversation, head)) {
              if (row.live_key === null) continue;
              keyToItem.set(row.live_key, row.item_id as ItemId);
              itemToKey.set(row.item_id, row.live_key);
            }
          });
          const settled = new Set<string>();
          const streaming = new Set<string>();
          const pending = new Map<string, Map<string, string>>();

          const place = (
            streams: Map<string, string>,
            stream: string,
            offset: number,
            text: string,
          ) => {
            const before = streams.get(stream) ?? "";
            streams.set(
              stream,
              offset <= before.length ? before.slice(0, offset) + text : before + text,
            );
          };

          const step = (batch: ReadonlyArray<Inbox>) =>
            Effect.gen(function* () {
              const failed = batch.find((input) => input._tag === "failed");
              if (failed !== undefined) return yield* wireError(UNREADABLE)(failed.cause);
              const frames: Array<EngineConversationFrame> = [];
              const events = batch.flatMap((input) =>
                input._tag === "event" ? [input.event] : [],
              );
              const opened: Array<string> = [];
              const closed: Array<string> = [];
              for (const event of events) {
                if (event._tag === "ItemOpened" && event.key !== null) {
                  keyToItem.set(event.key, event.itemId);
                  itemToKey.set(event.itemId, event.key);
                  opened.push(event.key);
                }
                if (event._tag === "ItemClosed") closed.push(event.itemId);
              }
              if (events.length > 0) {
                const { changed, now } = yield* atHead(
                  sql,
                  conversations,
                  conversation,
                  (client, now) =>
                    Effect.gen(function* () {
                      const source = yield* recordsOn(client);
                      return { changed: yield* source.changesAtHead(conversation, cursor), now };
                    }),
                );
                const top = headerOf(now, yield* Clock.currentTimeMillis);
                const topJson = headerJson(top);
                const to = now.headSeq;
                const any =
                  changed.runs.length + changed.items.length + changed.requests.length > 0;
                if (any || topJson !== lastHeader) {
                  frames.push(
                    ...changesFrames(
                      {
                        epoch,
                        from: cursor,
                        to,
                        ...(topJson === lastHeader ? {} : { header: top }),
                      },
                      changed,
                      changesBytes,
                    ),
                  );
                  lastHeader = topJson;
                  cursor = to;
                }
                // Another agent took the conversation over on a new thread, or a compaction of unknown
                // size ended a run: its reading goes, a live one the held state never had included.
                if (
                  now.context === null &&
                  (heldContext !== null ||
                    events.some((event) => event._tag === "RunEnded" && event.context === null))
                ) {
                  frames.push({ type: "context.cleared" });
                }
                heldContext = now.context;
              }
              // The boundary records are sent: their streamed text goes.
              for (const itemId of closed) {
                const key = itemToKey.get(itemId);
                if (key !== undefined) {
                  itemToKey.delete(itemId);
                  keyToItem.delete(key);
                  settled.add(key);
                  if (settled.size > SETTLED_KEYS) settled.delete(settled.values().next().value!);
                }
                if (streaming.delete(itemId)) {
                  frames.push({ type: "live.settle", itemId: itemId as ItemId });
                }
              }
              // Text that streamed before its item was committed opens with it.
              for (const key of opened) {
                const streams = pending.get(key);
                const itemId = keyToItem.get(key);
                pending.delete(key);
                if (streams === undefined || itemId === undefined) continue;
                for (const [stream, text] of streams) {
                  streaming.add(itemId);
                  frames.push(...liveFrames(itemId, stream, text, { open: true }));
                }
              }
              // Deltas, contiguous ones joined.
              let run: { itemId: ItemId; stream: string; offset: number; text: string } | null =
                null;
              const flush = () => {
                if (run === null) return;
                streaming.add(run.itemId);
                frames.push(
                  ...liveFrames(run.itemId, run.stream, run.text, {
                    open: false,
                    offset: run.offset,
                  }),
                );
                run = null;
              };
              for (const input of batch) {
                if (input._tag !== "live") continue;
                const frame = input.frame;
                switch (frame._tag) {
                  case "Open":
                    flush();
                    for (const entry of frame.items) {
                      if (settled.has(entry.key)) continue;
                      const itemId = keyToItem.get(entry.key);
                      if (itemId === undefined) {
                        const streams = pending.get(entry.key) ?? new Map<string, string>();
                        streams.set(entry.stream, entry.text);
                        pending.set(entry.key, streams);
                        continue;
                      }
                      streaming.add(itemId);
                      frames.push(...liveFrames(itemId, entry.stream, entry.text, { open: true }));
                    }
                    for (const entry of frame.progress ?? []) {
                      frames.push({
                        type: "progress",
                        itemId: entry.key as ItemId,
                        value: entry.value,
                      });
                    }
                    break;
                  case "Append": {
                    if (settled.has(frame.key)) break;
                    const itemId = keyToItem.get(frame.key);
                    if (itemId === undefined) {
                      flush();
                      const streams = pending.get(frame.key) ?? new Map<string, string>();
                      place(streams, frame.stream, frame.offset, frame.text);
                      pending.set(frame.key, streams);
                      if (pending.size > PENDING_KEYS) pending.delete(pending.keys().next().value!);
                      break;
                    }
                    const current = run as {
                      itemId: ItemId;
                      stream: string;
                      offset: number;
                      text: string;
                    } | null;
                    if (
                      current !== null &&
                      current.itemId === itemId &&
                      current.stream === frame.stream &&
                      current.offset + current.text.length === frame.offset
                    ) {
                      current.text += frame.text;
                    } else {
                      flush();
                      run = {
                        itemId,
                        stream: frame.stream,
                        offset: frame.offset,
                        text: frame.text,
                      };
                    }
                    break;
                  }
                  case "Progress":
                    flush();
                    frames.push({
                      type: "progress",
                      itemId: frame.key as ItemId,
                      value: frame.value,
                    });
                    break;
                  case "Context":
                    flush();
                    frames.push({ type: "context", usage: frame.usage });
                    break;
                  default:
                    break;
                }
              }
              flush();
              return frames;
            });

          const take = Effect.gen(function* () {
            const first = yield* Queue.takeAll(inbox);
            if (Duration.isZero(coalesce)) return first;
            yield* Effect.sleep(coalesce);
            return [...first, ...(yield* Queue.clear(inbox))];
          });

          // The opening is one message, as it always was: a window within its budget, its finished
          // runs' closed cards in their summaries, and `synchronized` ends it, so the conversation
          // is drawn on one message. What only the live text needs is read once it left.
          return Stream.concat(
            Stream.fromIterable(opening),
            Stream.unwrap(
              Effect.as(
                openKeys,
                Stream.fromEffectRepeat(Effect.flatMap(take, step)).pipe(Stream.flattenIterable),
              ),
            ),
          );
        }).pipe(Effect.catch(wireError(UNREADABLE))),
      ).pipe(Stream.catch((cause) => Stream.fromEffect(wireError(UNREADABLE)(cause))));
    };

    const readArchived: EngineWireShape["readArchived"] = (protocol) => {
      const refused = protocolRefusal(protocol);
      if (refused !== undefined)
        return Effect.fail(new EngineWireError({ message: refused.message }));
      return Effect.gen(function* () {
        const ids = yield* sql<{ readonly conversation_id: string; readonly archived_at: number }>`
          SELECT conversation_id,
            (SELECT at FROM engine_event e WHERE e.conversation_id = c.conversation_id
              AND type = 'ConversationArchived' ORDER BY seq DESC LIMIT 1) AS archived_at
          FROM engine_conversation c WHERE owner_kind = 'conversation'
            AND EXISTS (SELECT 1 FROM engine_event e WHERE e.conversation_id = c.conversation_id
              AND type = 'ConversationArchived')
        `;
        return (yield* Effect.forEach(ids, (row) =>
          readConversationView(row.conversation_id as ConversationId).pipe(
            Effect.provideService(Conversations, conversations),
            Effect.provideService(SqlClient.SqlClient, sql),
            Effect.map((view) =>
              view?.archived
                ? [
                    {
                      archivedAt: DateTime.formatIso(DateTime.makeUnsafe(row.archived_at)),
                      view,
                    },
                  ]
                : [],
            ),
          ),
        )).flat();
      }).pipe(Effect.catch(wireError(UNREADABLE)));
    };

    // The list every socket opens with: read once and followed by commit for all of them.
    const listed = options.listed ?? (yield* makeHeldConversations);

    const subscribeRows: EngineWireShape["subscribeRows"] = (input, caller) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Stream.make(refused);
      return Stream.unwrap(
        Effect.gen(function* () {
          const { views, changes } = yield* listed.open;
          const rowOf = (view: ConversationView) =>
            conversationRowOf(view, { environmentId: caller.environmentId, epoch: caller.epoch });
          const rows = views.map(rowOf);
          const opening: ReadonlyArray<EngineRowsFrame> = [
            {
              type: "snapshot",
              protocol: Math.max(...MATE_ENGINE_PROTOCOLS),
              epoch: caller.epoch,
              rows,
            },
            { type: "synchronized", epoch: caller.epoch },
          ];
          const changed = Effect.map(changes, (batch) =>
            batch.map((view): EngineRowsFrame => ({ type: "row", row: rowOf(view) })),
          );
          return Stream.concat(
            Stream.fromIterable(opening),
            Stream.fromEffectRepeat(changed).pipe(Stream.flattenIterable),
          );
        }).pipe(Effect.catch(wireError(UNREADABLE))),
      ).pipe(Stream.catch((cause) => Stream.fromEffect(wireError(UNREADABLE)(cause))));
    };

    const readEarlier: EngineWireShape["readEarlier"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      const conversation = input.conversationId;
      const widest = Math.min(
        input.groups ?? ENGINE_WIRE_BUDGETS.windowGroups,
        ENGINE_WIRE_BUDGETS.earlierGroupsMax,
      );
      // Read once for the widest page; a page over its budget is narrowed, never read again. Its
      // finished runs come with what their closed cards draw, as an opening's do.
      return Effect.gen(function* () {
        const all = yield* records.groups(conversation);
        const asked = records.pickGroups(all, widest, input.beforeOrdinal);
        const narrow = yield* records.windowsOf(conversation, asked.runIds);
        const { runs: finished, cardsOf } = yield* sentRuns.open(conversation, asked.groups);
        return yield* pageOf(
          (count) =>
            Effect.sync(() => {
              const picked = records.pickGroups(all, count, input.beforeOrdinal);
              const window = narrow(picked.runIds, picked.window);
              return { records: window, window: window.window, more: window.window.earlier };
            }),
          widest,
          ENGINE_WIRE_BUDGETS.earlierBytes,
          (page, _raw, room) =>
            Effect.gen(function* () {
              const cards = yield* closedCards(
                page.runs.flatMap((run) => finished.get(run.id) ?? []),
                page.items.map((item) => item.runId),
                room,
                cardsOf,
              );
              return {
                ...page,
                runs: yield* Effect.forEach(page.runs, (run) => {
                  const sent = cards.of.get(run.id);
                  return sent === undefined
                    ? Effect.succeed(run)
                    : Effect.map(decodeSentCards(sent), (cards) => ({
                        ...run,
                        summary: { ...run.summary, cards },
                      }));
                }),
                items: fitWindowText(page.items, room - cards.bytes),
              };
            }),
        );
      }).pipe(Effect.catch(wireError(UNREADABLE)));
    };

    const readRun: EngineWireShape["readRun"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      const facts = input.only === "outcome" && input.facts === true;
      return pageOf(
        (limit) =>
          Effect.gen(function* () {
            const page = yield* records.runPage(input.conversationId, input.runId, {
              ...(input.beforeSeq === undefined ? {} : { beforeSeq: input.beforeSeq }),
              ...(input.afterSeq === undefined ? {} : { afterSeq: input.afterSeq }),
              ...(input.only === undefined ? {} : { only: input.only }),
              ...(input.tools === undefined ? {} : { tools: input.tools }),
              limit,
            });
            return {
              // A closed card's facts, as a snapshot's `RunSummary.cards` carry them.
              records: facts ? { ...page, items: page.items.map(factsItem) } : page,
              window: { oldestOrdinal: page.runs[0]?.ordinal ?? null, earlier: false },
              more: page.more,
            };
          }),
        Math.min(
          Math.max(1, input.limit ?? ENGINE_WIRE_BUDGETS.runPageItems),
          ENGINE_WIRE_BUDGETS.runPageItems,
        ),
        ENGINE_WIRE_BUDGETS.runPageBytes,
        // A closed card decodes a result whole: one cut here cost a request of its own before
        // the conversation drew (six of them on a window whose opening ran out of its budget).
        input.only === "outcome" && !facts
          ? (page, raw, room) =>
              Effect.succeed({ ...page, items: wholeOutcomeResults(page.items, raw.items, room) })
          : undefined,
      );
    };

    const readDetail: EngineWireShape["readDetail"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      return Effect.gen(function* () {
        const whole = yield* records.part(input.conversationId, input.itemId, input.part);
        if (whole === undefined) return { _tag: "Missing" } as const;
        const read = sliceUtf8(whole, input.range, ENGINE_WIRE_BUDGETS.detailBytes);
        return { _tag: "Detail", ...read } as const;
      }).pipe(Effect.catch(wireError(UNREADABLE)));
    };

    const receipts = receiptsOf(sql);
    const receipt: EngineWireShape["receipt"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      return Effect.gen(function* () {
        const stored = yield* receipts.read(input);
        if (stored === null) return { _tag: "None" } as const;
        return { _tag: "Found", result: stored } as const;
      }).pipe(Effect.catch(wireError(UNREADABLE)));
    };

    const recordPageHeight: EngineWireShape["recordPageHeight"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      return records
        .recordPageHeight(input.conversationId, input.itemId, input.width, input.height)
        .pipe(
          Effect.map((kept) =>
            kept ? { _tag: "Recorded" as const } : { _tag: "Missing" as const },
          ),
          Effect.catch(wireError(UNREADABLE)),
        );
    };

    const refusal = ({ protocol, conversationId, commandId }: EngineReceiptInput) => {
      const refused = protocolRefusal(protocol);
      if (refused !== undefined) return { _tag: "Unserved", unserved: refused } as const;
      if (conversations.kindOf(conversationId) !== "conversation")
        return { _tag: "Rejected", rejection: { reason: "not-a-conversation" } } as const;
      if (conversations.processPrefixes.some((prefix) => commandId.startsWith(prefix)))
        return {
          _tag: "Rejected",
          rejection: {
            reason: "unknown",
            detail: "This command id belongs to the engine. Send it again.",
          },
        } as const;
      return undefined;
    };

    const close = (
      input: EngineSettleInput,
      caller: WireCaller,
    ): Effect.Effect<EngineCallResult, EngineWireError> => {
      const refused = refusal(input);
      if (refused) return Effect.succeed(refused);
      return receipts
        .settle(
          input,
          input.messageKey === undefined
            ? undefined
            : requestKeyOf(caller.subject, { _tag: "Message", key: input.messageKey }),
        )
        .pipe(Effect.catch(wireError(UNTAKEN)));
    };

    const settle: EngineWireShape["settle"] = (input, caller) =>
      close(input, caller).pipe(
        Effect.map((result): EngineSettleResult => {
          if (result._tag === "Unserved") return result;
          if (result._tag === "Accepted") return { _tag: "Settled", became: "done", result };
          if (result.rejection.reason === "never-arrived")
            return { _tag: "Settled", became: "never_arrived", result: null };
          return { _tag: "Settled", became: "refused", result };
        }),
      );

    const command = (
      input: EngineReceiptInput,
      caller: WireCaller,
      body: Command,
      requestKey?: string,
      release?: Effect.Effect<void>,
    ): Effect.Effect<EngineCallResult, EngineWireError> => {
      const refused = refusal(input);
      if (refused) return Effect.succeed(refused);
      const { commandId, conversationId } = input;
      return conversations
        .ask({
          commandId,
          conversationId,
          principal: person(caller),
          command: body,
          ...(requestKey === undefined ? {} : { requestKey }),
        })
        .pipe(
          // An interrupted caller cannot know whether the mailbox committed its copies.
          Effect.onExit((exit) => {
            if (!release) return Effect.void;
            if (Exit.isSuccess(exit)) {
              const { duplicate } = exit.value;
              return !duplicate ? Effect.void : release;
            }
            return Cause.hasInterrupts(exit.cause) ? Effect.void : release;
          }),
          Effect.map((result): EngineCallResult => {
            const { duplicate: _duplicate, ...accepted } = result;
            return accepted;
          }),
          Effect.catchTags({
            CommandRejected: (rejected) =>
              Effect.succeed<EngineCallResult>({ _tag: "Rejected", rejection: rejected.rejection }),
          }),
          Effect.catch(wireError(UNTAKEN)),
        );
    };

    const beforePreparation = (
      input: EngineReceiptInput,
      key: string,
      prepare: () => Effect.Effect<EngineCallResult, EngineWireError>,
    ) => {
      const refused = refusal(input);
      if (refused) return Effect.succeed(refused);
      return receipts.read(input, key).pipe(
        Effect.catch(wireError(UNREADABLE)),
        Effect.flatMap((stored) => (stored === null ? prepare() : Effect.succeed(stored))),
      );
    };

    const withAgent = (
      input: EngineReceiptInput,
      caller: WireCaller,
      act: "ChooseAgent" | "Continue",
      asked: NonNullable<EngineContinueInput["on"]>,
    ) => {
      const key = requestKeyOf(
        caller.subject,
        act === "Continue" ? { _tag: act, on: asked } : { _tag: act, ...asked },
      );
      return beforePreparation(input, key, () =>
        Effect.gen(function* () {
          const on = yield* agentPick(input.conversationId, asked);
          if (on._tag === "Rejected") return on;
          return yield* command(
            input,
            caller,
            act === "Continue" ? { _tag: act, on: on.pick } : { _tag: act, ...on.pick },
            key,
          );
        }).pipe(Effect.catch(wireError(UNTAKEN))),
      );
    };

    const withMessage = (
      input: EngineSendInput | EngineSteerInput,
      caller: WireCaller,
      prepare: (key: string) => Effect.Effect<EngineCallResult, EngineWireError>,
    ) => {
      const key = requestKeyOf(caller.subject, { _tag: "Message", key: messageKey(input) });
      return beforePreparation(input, key, () => Effect.andThen(unfitContext(input), prepare(key)));
    };

    /**
     * Where the work stands, read for the message being written. One into a running turn hears none,
     * and while the agent still owes a turn of its own, that turn may move the work first.
     */
    const whereForWriting = (conversationId: ConversationId, where: WorkWhere["Service"]) =>
      conversations.state(conversationId).pipe(
        Effect.flatMap((state) =>
          state.activeRunId === null && !agentOwes(state)
            ? where.ahead(state.leases.map(({ lease }) => lease.alias))
            : Effect.void,
        ),
        Effect.ignore,
      );

    /**
     * A call carrying pictures: each claimed under the conversation's id before the step that
     * records it (the client lets its pending upload go once the call is answered), refused in
     * V1's words when one cannot be, and let go again when the step does not take it. A call
     * already answered returns its receipt and claims nothing again.
     */
    const withPictures = (
      input: EngineReceiptInput,
      caller: WireCaller,
      pictures: ReadonlyArray<ChatAttachment>,
      body: (claimed: ReadonlyArray<ChatAttachment>) => Command,
      checkedKey?: string,
    ): Effect.Effect<EngineCallResult, EngineWireError> => {
      const claims = options.pictures;
      if (claims === undefined || pictures.length === 0)
        return command(input, caller, body(pictures), checkedKey);
      const key = checkedKey ?? requestKeyOf(caller.subject, body(pictures));
      const claim = () =>
        Effect.gen(function* () {
          const claimed = yield* claims.claim(input.conversationId, pictures).pipe(
            Effect.map((held) => ({ held }) as const),
            Effect.catchTags({
              PicturesRefused: (refused) => Effect.succeed({ refused: refused.message } as const),
            }),
          );
          if ("refused" in claimed) {
            const stored = yield* receipts
              .read(input, key)
              .pipe(Effect.catch(wireError(UNREADABLE)));
            return (
              stored ??
              ({
                _tag: "Rejected",
                rejection: { reason: "attachment-refused", detail: claimed.refused },
              } satisfies EngineCallResult)
            );
          }
          return yield* command(
            input,
            caller,
            body(claimed.held),
            key,
            claims.release(claimed.held),
          );
        });
      return checkedKey === undefined ? beforePreparation(input, key, claim) : claim();
    };

    return {
      subscribe,
      subscribeRows,
      readArchived,
      readEarlier,
      readRun,
      readDetail,
      recordPageHeight,
      receipt,
      settle,
      send: (input, caller) =>
        // A crewmate's chat takes a person's message through its crew (`zerops.crew.command`),
        // which routes it to the crewmate's task; never straight into its conversation.
        withMessage(input, caller, (key) =>
          conversations.state(input.conversationId).pipe(
            Effect.map((state) => state.agent?.profile.kind === "crewmate"),
            Effect.orElseSucceed(() => false),
            Effect.flatMap((crewmate) =>
              crewmate
                ? Effect.succeed<EngineCallResult>({
                    _tag: "Rejected",
                    rejection: { reason: "unknown", detail: CREWMATE_SENDS },
                  })
                : withSettings(input.conversationId, input.settings, (settings) =>
                    withPictures(
                      input,
                      caller,
                      input.attachments ?? [],
                      (claimed) => ({
                        _tag: "Send",
                        ...settings,
                        ...(input.into === undefined ? {} : { into: input.into }),
                        text: input.text,
                        ...(input.context == null ? {} : { context: input.context }),
                        ...(input.attachments === undefined
                          ? {}
                          : {
                              attachments: claimed as ReadonlyArray<
                                ChatImageAttachment | ChatFileAttachment
                              >,
                            }),
                        // A mode a newer client knows and this engine does not: the default.
                        ...(input.interactionMode === undefined ||
                        input.interactionMode === "unknown"
                          ? {}
                          : { interactionMode: input.interactionMode }),
                        ...(input.locale === undefined ? {} : { locale: input.locale }),
                        ...(input.continues === undefined ? {} : { continues: input.continues }),
                        from: sendFrom(input),
                      }),
                      key,
                    ),
                  ),
            ),
          ),
        ),
      stop: (input, caller) =>
        // Older pages withdraw the message id itself to close an unanswered send.
        input.withdraw === true &&
        input.work === undefined &&
        input.itemId === undefined &&
        input.runId === String(input.commandId)
          ? close(input, caller)
          : command(
              input,
              caller,
              input.work !== undefined
                ? { _tag: "StopWork", itemId: input.work }
                : input.withdraw === true && input.itemId !== undefined
                  ? { _tag: "TakeBack", itemId: input.itemId }
                  : input.withdraw === true && input.runId !== undefined
                    ? { _tag: "Withdraw", runId: input.runId }
                    : {
                        _tag: "Stop",
                        ...(input.runId === undefined ? {} : { runId: input.runId }),
                        ...(input.expectTurnId === undefined
                          ? {}
                          : { expectTurnId: input.expectTurnId }),
                        ...(input.waiting === undefined ? {} : { waiting: input.waiting }),
                      },
            ),
      continue: (input, caller) =>
        input.on === undefined
          ? command(input, caller, { _tag: "Continue" })
          : withAgent(input, caller, "Continue", input.on),
      answer: (input, caller) => {
        const answer = input.answer;
        if (answer.kind === "unknown" && protocolRefusal(input.protocol) === undefined) {
          return Effect.succeed<EngineCallResult>({
            _tag: "Rejected",
            rejection: {
              reason: "unknown",
              detail: `This Mate cannot take a ${answer.type} answer.`,
            },
          });
        }
        // Each question's pictures, claimed together and given back to their questions.
        const byQuestion = Object.entries(
          answer.kind === "input" ? (answer.attachmentsByQuestionId ?? {}) : {},
        );
        return withPictures(
          input,
          caller,
          byQuestion.flatMap(([, pictures]) => pictures),
          (claimed) => {
            let at = 0;
            const attachmentsByQuestionId = Object.fromEntries(
              byQuestion.map(([question, pictures]) => {
                const mine = claimed.slice(at, at + pictures.length);
                at += pictures.length;
                return [question, mine];
              }),
            );
            return {
              _tag: "Answer",
              requestId: input.requestId,
              answer:
                answer.kind === "approval"
                  ? { decision: answer.decision }
                  : answer.kind === "input"
                    ? {
                        answers: answer.answers,
                        ...(answer.attachmentsByQuestionId === undefined
                          ? {}
                          : { attachmentsByQuestionId }),
                      }
                    : answer.kind === "secret"
                      ? {
                          outcome: answer.outcome,
                          ...(answer.empty === undefined ? {} : { empty: answer.empty }),
                          ...(answer.projectId === undefined
                            ? {}
                            : { projectId: answer.projectId }),
                          ...(answer.restarted === undefined
                            ? {}
                            : { restarted: answer.restarted }),
                          ...(answer.notRestarted === undefined
                            ? {}
                            : { notRestarted: answer.notRestarted }),
                        }
                      : answer.kind === "origin"
                        ? { outcome: answer.outcome }
                        : answer.kind === "mirror" || answer.kind === "github-send"
                          ? {
                              outcome: answer.outcome,
                              ...(answer.url === undefined ? {} : { url: answer.url }),
                              ...(answer.kind !== "github-send" || answer.head === undefined
                                ? {}
                                : { head: answer.head }),
                            }
                          : answer.kind === "board"
                            ? {
                                outcome: answer.outcome,
                                ...(answer.taskId === undefined ? {} : { taskId: answer.taskId }),
                                ...(answer.taskIds === undefined
                                  ? {}
                                  : { taskIds: answer.taskIds }),
                              }
                            : null,
              // A card's record is worded by the engine: the client's words never reach it.
              summary:
                answer.kind === "secret" ||
                answer.kind === "origin" ||
                answer.kind === "mirror" ||
                answer.kind === "github-send" ||
                answer.kind === "board"
                  ? ""
                  : input.summary,
              ...(input.fromCall === true ? { call: true as const } : {}),
            };
          },
        );
      },
      dismiss: (input, caller) =>
        command(input, caller, {
          _tag: "Dismiss",
          requestId: input.requestId,
        }),
      // Pictures are claimed into the asset store as a send's are, before the engine is told.
      steer: (input, caller) =>
        withMessage(input, caller, (key) =>
          withSettings(input.conversationId, input.settings, (settings) =>
            withPictures(
              input,
              caller,
              input.attachments ?? [],
              (claimed) => ({
                _tag: "Steer",
                ...settings,
                runId: input.runId,
                text: input.text,
                ...(input.context == null ? {} : { context: input.context }),
                ...(input.attachments === undefined
                  ? {}
                  : {
                      attachments: claimed as ReadonlyArray<
                        ChatImageAttachment | ChatFileAttachment
                      >,
                    }),
                ...(input.about === undefined ? {} : { about: input.about }),
                ...(input.fromPanel === true ? { panel: true as const } : {}),
                ...(input.forBoard === true ? { board: true as const } : {}),
                ...(input.fromCall === true ? { call: true as const } : {}),
              }),
              key,
            ),
          ),
        ),
      switchModel: (input, caller) =>
        command(input, caller, {
          _tag: "SwitchModel",
          model: input.model,
          ...(input.options === undefined ? {} : { options: input.options }),
        }),
      setArchived: (input, caller) =>
        command(input, caller, {
          _tag: input.archived ? "Archive" : "Unarchive",
        }),
      setRuntimeMode: (input, caller) =>
        command(input, caller, {
          _tag: "SetRuntimeMode",
          runtimeMode: input.runtimeMode,
        }),
      prepareSession: (input, caller) =>
        command(input, caller, {
          _tag: "PrepareSession",
        }).pipe(
          Effect.tap((answer) =>
            answer._tag === "Accepted" && Option.isSome(workWhere)
              ? whereForWriting(input.conversationId, workWhere.value)
              : Effect.void,
          ),
        ),
      assignAgent: (input, caller) => withAgent(input, caller, "ChooseAgent", input),
    } satisfies EngineWireShape;
  });
