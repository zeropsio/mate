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
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import {
  CommandResult,
  ConversationHeader,
  ENGINE_WIRE_BUDGETS,
  EngineWireError,
  MATE_ENGINE_PROTOCOLS,
  type ChatAttachment,
  type ChatFileAttachment,
  type ChatImageAttachment,
  type CommandId,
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
  type EngineStopInput,
  type EngineContinueInput,
  type EngineSubscribeInput,
  type EngineSubscribeRowsInput,
  type EngineUnserved,
  type EngineWindow,
  Item,
  type ItemId,
  type KnownEngineEvent,
  type Principal,
  type Request,
} from "@t3tools/contracts";

import { CLOSED_CARD_RESULT_TOOLS } from "@t3tools/client-runtime/zerops/model";

import { ProviderService } from "../../provider/Services/ProviderService.ts";
import { Conversations } from "../Conversations.ts";
import type { Command } from "../domain/command.ts";
import type { ConversationState } from "../domain/state.ts";
import { LiveBus, type LiveFrame } from "../LiveBus.ts";
import { conversationRowOf } from "../read/conversationRow.ts";
import { runStatusOf } from "../read/runState.ts";
import { readConversationView, type ConversationView } from "../read/conversationView.ts";
import { makeHeldConversations, type HeldConversations } from "../read/heldConversations.ts";
import {
  bytesOf,
  changesFrames,
  FACTS_VERSION,
  factsItem,
  fitItem,
  fitOutcomeItem,
  fitRecords,
  fitRequest,
  frameSizer,
  liveFrames,
  sliceUtf8,
  wholeOutcomeResults,
} from "./budget.ts";
import { cardOf, makeRecords } from "./records.ts";
import { WindowPins, type MessagePictures } from "../ports.ts";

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
  ) => Stream.Stream<EngineConversationFrame, EngineWireError>;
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

const decodeResult = Schema.decodeUnknownEffect(Schema.fromJsonString(CommandResult));

/**
 * Where a person's send came from, as the person item keeps it (`ItemFrom`): a task they took from
 * the Board is its brief, drawn as its card with the brief as what its asker wrote (the putter saw
 * and put it), and the conversation the task's from then on; a press on a page, a Board toggle or a
 * Draft's card aims it; else they typed it. A client names only these: a Mate's message or a word on
 * a task never comes over the wire.
 */
export const sendFrom = (
  input: Pick<EngineSendInput, "text" | "fromPanel" | "forBoard" | "about" | "taken">,
): ItemFrom => {
  if (input.taken !== undefined)
    return {
      kind: "task",
      taskId: input.taken.taskId,
      source: input.taken.source,
      ask: input.text,
    };
  if (input.fromPanel !== true && input.forBoard !== true && input.about === undefined)
    return { kind: "person" };
  return {
    kind: "aimed",
    ...(input.fromPanel === true ? { panel: true as const } : {}),
    ...(input.forBoard === true ? { board: true as const } : {}),
    ...(input.about === undefined ? {} : { about: input.about }),
  };
};
/** A header as text: a subscriber is sent it again only when this changes. */
const headerJson = Schema.encodeSync(Schema.fromJsonString(ConversationHeader));

const headerOf = (state: ConversationState): ConversationHeader => {
  const activeRun = state.activeRunId === null ? null : (state.runs[state.activeRunId] ?? null);
  const lastEnded = Object.values(state.runs)
    .filter((run) => run.state === "ended")
    .reduce<typeof activeRun>(
      (latest, run) => (latest === null || run.ordinal > latest.ordinal ? run : latest),
      null,
    );
  return {
    conversationId: state.conversationId,
    runStatus: runStatusOf({ activeRun, lastEnded }),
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
          },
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
/** Outcome items a run's first read asks for; the next is sized by what these weighed. */
const OUTCOME_FIRST_READ = 32;
/** Keys of items whose boundary was sent: their late deltas are dropped. */
const SETTLED_KEYS = 512;
/** Conversations whose last snapshot is kept: at most this many window budgets (256 KiB) held. */
const SNAPSHOTS_KEPT = 8;

export const makeEngineWire = (options: EngineWireOptions = {}) =>
  Effect.gen(function* () {
    const conversations = yield* Conversations;
    const live = yield* LiveBus;
    const sql = yield* SqlClient.SqlClient;
    const records = yield* makeRecords;
    const coalesce = Duration.fromInputUnsafe(options.coalesce ?? "50 millis");
    const resumeRecords = options.resumeRecords ?? ENGINE_WIRE_BUDGETS.resumeRecords;
    const snapshotBytes = options.snapshotBytes ?? ENGINE_WIRE_BUDGETS.snapshotBytes;
    const changesBytes = options.changesBytes ?? ENGINE_WIRE_BUDGETS.changesBytes;
    const providers = yield* Effect.serviceOption(ProviderService);
    const pins = yield* Effect.serviceOption(WindowPins);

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
     * The window snapshot, within its budget: fewer older groups, then a shorter live tail. Read
     * once, narrowed in memory (`windowsOf`), each record cut and counted once (`frameSizer`).
     */
    const readSnapshot = (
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
        // A live crew run's card stays in view until its run ends, wherever its run is.
        const pinned = Option.isSome(pins) ? yield* pins.value.itemsIn(conversation) : [];
        const narrow = yield* records.windowsOf(
          conversation,
          records.pickGroups(all, count).runIds,
          pinned,
        );
        const sizer = frameSizer();
        for (;;) {
          const picked = records.pickGroups(all, count);
          const window = narrow(picked.runIds, picked.window);
          const frame: Extract<EngineConversationFrame, { readonly type: "snapshot" }> = {
            type: "snapshot",
            protocol: Math.max(...MATE_ENGINE_PROTOCOLS),
            epoch,
            origin,
            head,
            header: top,
            runs: window.runs.map(sizer.fitRun),
            items: window.items.map(sizer.fitItem),
            requests: window.requests.map(sizer.fitRequest),
            window: window.window,
          };
          let bytes = sizer.bytesOf(frame);
          if (bytes <= snapshotBytes) return { frame, bytes, wholes: window.wholes };
          if (count > 1) {
            count -= 1;
            continue;
          }
          // The newest group alone is over: its oldest work goes, its messages, crew cards and asks
          // stay (a crew card opens its run as a person's message does).
          const items = [...frame.items];
          while (items.length > 0 && bytes > snapshotBytes) {
            const index = items.findIndex(
              (item) =>
                item.kind !== "person" &&
                item.kind !== "request" &&
                !(item.kind === "note" && item.card !== undefined),
            );
            if (index === -1) break;
            bytes -= sizer.listed(items[index]!, items.length);
            items.splice(index, 1);
          }
          return { frame: { ...frame, items }, bytes, wholes: window.wholes };
        }
      });

    type Snapshot = Effect.Success<ReturnType<typeof readSnapshot>>;

    /** Whether each long message a snapshot shows still reads as it shows it. */
    const wholesStand = (kept: Snapshot) =>
      Effect.map(records.wholeNotes(kept.wholes), (now) =>
        kept.frame.items.every((shown) => {
          const whole = now.get(shown.id);
          if (whole === undefined || shown.kind !== "note") return true;
          const { cut: _cut, ...bare } = shown;
          const again = fitItem({ ...bare, text: whole });
          return (
            again.kind === "note" &&
            again.text === shown.text &&
            again.cut?.total === shown.cut?.total
          );
        }),
      );
    /**
     * The snapshot each of the conversations opened last was sent, by what it was read at: a
     * reload, a second tab or a reconnect of a conversation nothing changed in since is sent it
     * again, never read again. A commit moves the head past it; a page's height, kept beside its
     * call and never committed, moves `measured` past every one, before it is written and after;
     * a long message's whole, which a step may write with no event, is read again on each hit. A
     * snapshot over its budget (a window of messages that cannot be cut) is never kept.
     */
    const snapshots = new Map<ConversationId, { readonly key: string; readonly read: Snapshot }>();
    let measured = 0;
    const snapshot = (
      conversation: ConversationId,
      top: ConversationHeader,
      groupsAsked: number,
      head: number,
      epoch: number,
      origin: string,
    ) =>
      Effect.gen(function* () {
        const key = `${origin}:${epoch}:${head}:${groupsAsked}:${measured}`;
        const kept = snapshots.get(conversation);
        if (
          kept?.key === key &&
          headerJson(kept.read.frame.header) === headerJson(top) &&
          (yield* wholesStand(kept.read))
        ) {
          snapshots.delete(conversation);
          snapshots.set(conversation, kept);
          return kept.read.frame;
        }
        const read = yield* readSnapshot(conversation, top, groupsAsked, head, epoch, origin);
        snapshots.delete(conversation);
        if (read.bytes <= snapshotBytes) snapshots.set(conversation, { key, read });
        for (const oldest of snapshots.keys()) {
          if (snapshots.size <= SNAPSHOTS_KEPT) break;
          snapshots.delete(oldest);
        }
        return read.frame;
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
      ) => EnginePage,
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
            return widen === undefined ? page : widen(page, got.records, budget - bytes);
          n = Math.max(1, Math.floor(n / 2));
        }
      }).pipe(Effect.catch(wireError(UNREADABLE)));

    /**
     * The finished runs of a snapshot whose closed cards draw a result it does not carry: the
     * ones it names in `outcomes`, whose `outcome` frames follow its `synchronized`.
     */
    const followingRuns = (
      frame: Extract<EngineConversationFrame, { readonly type: "snapshot" }>,
    ) => {
      const carried = new Map<string, number>();
      for (const item of frame.items)
        if (item.runId !== null) carried.set(item.runId, (carried.get(item.runId) ?? 0) + 1);
      return frame.runs.filter(
        (run) =>
          run.end !== null &&
          Object.keys(run.summary.calls).length > 0 &&
          (carried.get(run.id) ?? 0) < run.summary.items,
      );
    };

    /**
     * One `outcome` frame for each of `runs` (`followingRuns`), in order: what its closed card
     * draws its result from, as `engine.readRun` reads it (`only: "outcome"`) from the run's
     * start, with each result whole up to the outcome's budget. Each row is read, fitted and
     * counted once; a read is sized by what the one before it learned an item weighs. A frame
     * stays within a frame's budget and all of them within the opening's; a run the budget ends
     * in says `more`, and one it never reaches, or that cannot be read, has a frame with no items
     * that says `more`: the client reads what is left.
     */
    const outcomeFrames = (
      conversation: ConversationId,
      runs: Extract<EngineConversationFrame, { readonly type: "snapshot" }>["runs"],
      tools: ReadonlyArray<string>,
    ) =>
      Effect.gen(function* () {
        type Outcome = Extract<EngineConversationFrame, { readonly type: "outcome" }>;
        const unread = (runId: Outcome["runId"]): Outcome => ({
          type: "outcome",
          runId,
          items: [],
          requests: [],
          more: true,
        });
        const frames: Array<Outcome> = [];
        let left: number = ENGINE_WIRE_BUDGETS.outcomesBytes;
        // The tools that failed in a card, read once for all of its runs: a card of sixteen runs
        // was read whole for each of them (27 of an opening's 30 reads were of two such cards).
        let grouped: Effect.Success<ReturnType<typeof records.groups>> | undefined;
        const failedIn = new Map<ReadonlyArray<string>, ReadonlyArray<unknown>>();
        const failedToolsOf = (runId: string) =>
          Effect.gen(function* () {
            grouped ??= yield* records.groups(conversation);
            const card = cardOf(grouped, runId) ?? [runId];
            const known = failedIn.get(card);
            if (known !== undefined) return known;
            const read = yield* records.failedTools(conversation, card);
            failedIn.set(card, read);
            return read;
          });
        for (const run of runs) {
          // Too little left for a call's record: the runs after it are the client's to read.
          if (left < ENGINE_WIRE_BUDGETS.itemBytes) {
            frames.push(unread(run.id));
            continue;
          }
          const budget = Math.min(left, ENGINE_WIRE_BUDGETS.outcomeFrameBytes);
          const read = yield* Effect.gen(function* () {
            const items: Array<{ readonly item: Item; readonly bytes: number }> = [];
            let requests: ReadonlyArray<Request> | undefined;
            let taken = 0;
            let more = false;
            let afterSeq = 0;
            let limit = OUTCOME_FIRST_READ;
            const failedTools = yield* failedToolsOf(run.id);
            reading: for (;;) {
              // The run's record is the snapshot's: its summary is not read again for each page.
              const page = yield* records.runPage(conversation, run.id, {
                afterSeq,
                only: "outcome",
                tools,
                limit,
                failedTools,
                runs: false,
              });
              if (requests === undefined) {
                requests = page.requests.map(fitRequest);
                taken += bytesOf(requests);
              }
              for (const record of page.items) {
                const item = fitOutcomeItem(record);
                const bytes = bytesOf(item) + 1;
                if (taken + bytes > budget) {
                  more = true;
                  break reading;
                }
                items.push({ item, bytes });
                taken += bytes;
              }
              if (!page.more || page.items.length === 0) break;
              afterSeq = Math.max(...page.items.map((item) => item.seq));
              limit = Math.min(
                ENGINE_WIRE_BUDGETS.runPageItems,
                Math.max(1, Math.ceil((budget - taken) / (taken / items.length))),
              );
            }
            // Nothing of it fits: the client reads the run from its start.
            if (more && items.length === 0) return { frame: unread(run.id), taken: 0 };
            const frame: Outcome = {
              type: "outcome",
              runId: run.id,
              items: items.map((next) => next.item),
              requests: requests ?? [],
              more,
            };
            return { frame, taken };
          }).pipe(Effect.orElseSucceed(() => ({ frame: unread(run.id), taken: 0 })));
          frames.push(read.frame);
          left -= read.taken;
        }
        return frames;
      });

    /** A run's closed cards, with the failed tools they were read with. */
    type KeptCards = {
      readonly items: ReadonlyArray<Item>;
      readonly more: boolean;
      readonly failed: ReadonlyArray<unknown>;
    };
    /**
     * Closed cards as a run's tally keeps them: their items encoded, with the reading of facts
     * that made them (`FACTS_VERSION`). Read back only by the same reading, and only as items
     * that decode; anything else is read again.
     */
    const KeptCardsRecord = Schema.Struct({
      version: Schema.Literal(FACTS_VERSION),
      items: Schema.Array(Item),
      more: Schema.Boolean,
      failed: Schema.Array(Schema.Unknown),
    });
    const keptOf = (value: unknown): KeptCards | undefined =>
      Option.getOrUndefined(Schema.decodeUnknownOption(KeptCardsRecord)(value));
    const keptRecordOf = (cards: KeptCards) =>
      Option.getOrUndefined(
        Schema.encodeUnknownOption(KeptCardsRecord)({ version: FACTS_VERSION, ...cards }),
      );
    const sameTools = (a: ReadonlyArray<unknown>, b: ReadonlyArray<unknown>) =>
      a.length === b.length && a.every((tool) => b.includes(tool));

    /**
     * What a finished run's closed card draws from, as `engine.readRun` reads it
     * (`only: "outcome"`) from its start, each call's result as its facts (`factsItem`), within
     * `cardsBytes`: past it `more`.
     */
    const readCards = (
      conversation: ConversationId,
      runId: Extract<EngineConversationFrame, { readonly type: "snapshot" }>["runs"][number]["id"],
      failedTools: ReadonlyArray<unknown>,
    ) =>
      Effect.gen(function* () {
        const items: Array<Item> = [];
        let taken = 0;
        let more = false;
        let afterSeq = 0;
        let limit = OUTCOME_FIRST_READ;
        reading: for (;;) {
          const page = yield* records.runPage(conversation, runId, {
            afterSeq,
            only: "outcome",
            tools: CLOSED_CARD_RESULT_TOOLS,
            limit,
            failedTools,
            runs: false,
          });
          for (const record of page.items) {
            const item = factsItem(record);
            const bytes = bytesOf(item) + 1;
            if (taken + bytes > ENGINE_WIRE_BUDGETS.cardsBytes) {
              more = true;
              break reading;
            }
            items.push(item);
            taken += bytes;
          }
          if (!page.more || page.items.length === 0) break;
          afterSeq = Math.max(...page.items.map((item) => item.seq));
          limit = ENGINE_WIRE_BUDGETS.runPageItems;
        }
        return { items, more, failed: failedTools } satisfies KeptCards;
      });

    /**
     * A snapshot to a subscriber that asks no `outcomes`: each finished run whose closed card
     * draws a result it does not carry, with that card's facts (`RunSummary.cards`), newest run
     * first within `cardsBytes` and what the snapshot's own budget leaves. Read once after the run
     * ended and kept in its tally (`records.keepCards`) until one of its items changes, a tool
     * fails in its card that had not, or another reading of facts (`FACTS_VERSION`) serves it; read
     * again then. Kept since a finished run's cards are read by each opening of its conversation
     * (up to its window's runs, each a page or more of results) and change only with its items. A run they do not fit says `more` with
     * none, one that cannot be read says nothing: the client reads it after `synchronized`.
     */
    const withCards = (
      conversation: ConversationId,
      frame: Extract<EngineConversationFrame, { readonly type: "snapshot" }>,
    ) =>
      Effect.gen(function* () {
        const wanting = followingRuns(frame);
        if (wanting.length === 0) return frame;
        const kept = yield* records.keptCards(wanting.map((run) => run.id));
        let grouped: Effect.Success<ReturnType<typeof records.groups>> | undefined;
        const failedIn = new Map<ReadonlyArray<string>, ReadonlyArray<unknown>>();
        const failedToolsOf = (runId: string) =>
          Effect.gen(function* () {
            grouped ??= yield* records.groups(conversation);
            const card = cardOf(grouped, runId) ?? [runId];
            const known = failedIn.get(card);
            if (known !== undefined) return known;
            const read = yield* records.failedTools(conversation, card);
            failedIn.set(card, read);
            return read;
          });
        const cards = new Map<
          string,
          { readonly items: ReadonlyArray<Item>; readonly more: boolean }
        >();
        let left = Math.min(ENGINE_WIRE_BUDGETS.cardsBytes, snapshotBytes - bytesOf(frame));
        for (const run of [...wanting].sort((a, b) => b.ordinal - a.ordinal)) {
          // Too little left for a call's record: the runs after it are read after the snapshot.
          if (left < ENGINE_WIRE_BUDGETS.itemBytes) {
            cards.set(run.id, { items: [], more: true });
            continue;
          }
          const read = yield* Effect.gen(function* () {
            const failed = yield* failedToolsOf(run.id);
            const held = kept.get(run.id);
            const stored = keptOf(held?.cards);
            if (stored !== undefined && sameTools(stored.failed, failed)) return stored;
            const fresh = yield* readCards(conversation, run.id, failed);
            const record = keptRecordOf(fresh);
            if (held !== undefined && record !== undefined)
              yield* records.keepCards(run.id, held.rev, record).pipe(Effect.ignore);
            return fresh;
          }).pipe(Effect.orElseSucceed(() => undefined));
          if (read === undefined) continue;
          const shown = { items: read.items, more: read.more };
          const bytes = bytesOf(shown);
          if (bytes > left) {
            cards.set(run.id, { items: [], more: true });
            continue;
          }
          left -= bytes;
          cards.set(run.id, shown);
        }
        return {
          ...frame,
          runs: frame.runs.map((run) => {
            const card = cards.get(run.id);
            return card === undefined ? run : { ...run, summary: { ...run.summary, cards: card } };
          }),
        };
      });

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
          const origin = yield* records.origin;
          const head = yield* records.head(conversation);
          const after = input.after;
          const opening: Array<EngineConversationFrame> = [];
          /** The runs a snapshot names in `outcomes`: their frames follow `synchronized`. */
          let following: ReturnType<typeof followingRuns> = [];
          let cursor = head;
          let lastHeader = "";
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
              ? yield* records.changedSince(conversation, after.seq)
              : null;
          const state = yield* conversations.state(conversation);
          const top = headerOf(state);
          if (after !== undefined && changed !== null) {
            lastHeader = headerJson(top);
            cursor = Math.max(head, changed.to);
            opening.push(
              ...changesFrames(
                { epoch, from: after.seq, to: cursor, header: top },
                changed,
                changesBytes,
              ),
            );
          } else {
            if (resetReason !== undefined) opening.push({ type: "reset", reason: resetReason });
            const frame = yield* snapshot(
              conversation,
              top,
              input.groups ?? ENGINE_WIRE_BUDGETS.windowGroups,
              head,
              epoch,
              origin,
            );
            lastHeader = headerJson(frame.header);
            if (input.outcomes === undefined) opening.push(yield* withCards(conversation, frame));
            else {
              following = followingRuns(frame);
              opening.push({ ...frame, outcomes: following.map((run) => run.id) });
            }
          }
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

          // The live plane's keys for the items open now; later ones come with their records.
          const keyToItem = new Map<string, ItemId>();
          const itemToKey = new Map<string, string>();
          for (const row of yield* records.openItemKeys(conversation)) {
            if (row.live_key === null) continue;
            keyToItem.set(row.live_key, row.item_id as ItemId);
            itemToKey.set(row.item_id, row.live_key);
          }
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
                const changed = yield* records.changedSince(conversation, cursor);
                const now = yield* conversations.state(conversation);
                const top = headerOf(now);
                const topJson = headerJson(top);
                const to = Math.max(cursor, changed.to, ...events.map((event) => event.seq));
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
                // Another agent took the conversation over on a new thread: its reading goes.
                if (heldContext !== null && now.context === null) {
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

          // The opening is one message, as it always was: a window within its budget, and
          // `synchronized` ends it, so the conversation is drawn on a few kilobytes. The outcomes
          // its snapshot names follow, read after it went, each a message of its own: megabytes in
          // one message hold the socket's other frames back, pongs among them, and decode as one
          // task; ahead of the snapshot they held the conversation back by up to 580 KB.
          const opened =
            following.length === 0 || input.outcomes === undefined
              ? Stream.fromIterable(opening)
              : Stream.concat(
                  Stream.fromIterable(opening),
                  Stream.fromEffect(
                    outcomeFrames(conversation, following, input.outcomes.tools),
                  ).pipe(
                    Stream.flatMap((frames) =>
                      Stream.fromArrays(...frames.map((frame) => [frame])),
                    ),
                  ),
                );
          return Stream.concat(
            opened,
            Stream.fromEffectRepeat(Effect.flatMap(take, step)).pipe(Stream.flattenIterable),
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
          // A batch carries each conversation once, as last read.
          const changed = Effect.map(PubSub.takeAll(changes), (batch) =>
            [...new Map(batch.map((change) => [change.id, change.view])).values()].map(
              (view): EngineRowsFrame => ({ type: "row", row: rowOf(view) }),
            ),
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
      // Read once for the widest page; a page over its budget is narrowed, never read again.
      return Effect.gen(function* () {
        const all = yield* records.groups(conversation);
        const narrow = yield* records.windowsOf(
          conversation,
          records.pickGroups(all, widest, input.beforeOrdinal).runIds,
        );
        return yield* pageOf(
          (count) =>
            Effect.sync(() => {
              const picked = records.pickGroups(all, count, input.beforeOrdinal);
              const window = narrow(picked.runIds, picked.window);
              return { records: window, window: window.window, more: window.window.earlier };
            }),
          widest,
          ENGINE_WIRE_BUDGETS.earlierBytes,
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
          ? (page, raw, room) => ({
              ...page,
              items: wholeOutcomeResults(page.items, raw.items, room),
            })
          : undefined,
      );
    };

    const readDetail: EngineWireShape["readDetail"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      return Effect.gen(function* () {
        const whole = yield* records.part(input.conversationId, input.itemId, input.part);
        if (whole === undefined) return { _tag: "Missing" } as const;
        const budget = ENGINE_WIRE_BUDGETS.detailBytes;
        const total = new TextEncoder().encode(whole).length;
        const range = input.range;
        const read =
          range === "tail"
            ? sliceUtf8(whole, Math.max(0, total - budget), budget)
            : sliceUtf8(whole, range?.from ?? 0, Math.min(range?.bytes ?? budget, budget));
        return { _tag: "Detail", ...read } as const;
      }).pipe(Effect.catch(wireError(UNREADABLE)));
    };

    const receipt: EngineWireShape["receipt"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      return Effect.gen(function* () {
        const stored = yield* records.receipt(input.conversationId, input.commandId);
        if (stored === null) return { _tag: "None" } as const;
        return { _tag: "Found", result: yield* decodeResult(stored) } as const;
      }).pipe(Effect.catch(wireError(UNREADABLE)));
    };

    const recordPageHeight: EngineWireShape["recordPageHeight"] = (input) => {
      const refused = protocolRefusal(input.protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      const remeasured = Effect.sync(() => {
        measured += 1;
      });
      // Before the write and after it, whether it was kept or not: no snapshot read across it
      // is sent again.
      return remeasured
        .pipe(
          Effect.andThen(
            records.recordPageHeight(input.conversationId, input.itemId, input.width, input.height),
          ),
          Effect.ensuring(remeasured),
        )
        .pipe(
          Effect.map((kept) =>
            kept ? { _tag: "Recorded" as const } : { _tag: "Missing" as const },
          ),
          Effect.catch(wireError(UNREADABLE)),
        );
    };

    /** A person's command, under the client's id: the receipt, a refusal by the engine's rules. */
    const command = (
      protocol: number,
      conversationId: ConversationId,
      commandId: CommandId,
      caller: WireCaller,
      body: Command,
    ): Effect.Effect<EngineCallResult, EngineWireError> => {
      const refused = protocolRefusal(protocol);
      if (refused !== undefined) return Effect.succeed({ _tag: "Unserved", unserved: refused });
      const principal: Principal = { kind: "person", subject: caller.subject };
      return conversations.ask({ commandId, conversationId, principal, command: body }).pipe(
        Effect.map((accepted): EngineCallResult => accepted),
        Effect.catchTags({
          CommandRejected: (rejected) =>
            Effect.succeed<EngineCallResult>({ _tag: "Rejected", rejection: rejected.rejection }),
        }),
        Effect.catch(wireError(UNTAKEN)),
      );
    };

    /**
     * A call carrying pictures: each claimed under the conversation's id before the step that
     * records it (the client lets its pending upload go once the call is answered), refused in
     * V1's words when one cannot be, and let go again when the step does not take it. A call
     * already answered returns its receipt and claims nothing again.
     */
    const withPictures = (
      protocol: number,
      conversationId: ConversationId,
      commandId: CommandId,
      caller: WireCaller,
      pictures: ReadonlyArray<ChatAttachment>,
      body: (claimed: ReadonlyArray<ChatAttachment>) => Command,
    ): Effect.Effect<EngineCallResult, EngineWireError> => {
      const claims = options.pictures;
      if (claims === undefined || pictures.length === 0 || protocolRefusal(protocol) !== undefined)
        return command(protocol, conversationId, commandId, caller, body(pictures));
      return Effect.gen(function* () {
        const stored = yield* records
          .receipt(conversationId, commandId)
          .pipe(Effect.catch(wireError(UNREADABLE)));
        if (stored !== null)
          return yield* decodeResult(stored).pipe(Effect.catch(wireError(UNREADABLE)));
        const claimed = yield* claims.claim(conversationId, pictures).pipe(
          Effect.map((held) => ({ held }) as const),
          Effect.catchTags({
            PicturesRefused: (refused) => Effect.succeed({ refused: refused.message } as const),
          }),
        );
        if ("refused" in claimed)
          return {
            _tag: "Rejected",
            rejection: { reason: "attachment-refused", detail: claimed.refused },
          } satisfies EngineCallResult;
        // A claim is let go only on the step's own word that it did not take the call: its
        // refusal, or a failure. An interruption (the caller let go, the socket closed) says
        // nothing of the step, which commits once it is in the conversation's mailbox: releasing
        // then could delete the pictures of a message that is sent. A claim whose step never ran
        // stays as orphan copies; nothing sweeps claimed copies (the stale-upload sweep reads
        // pending uploads only).
        return yield* command(protocol, conversationId, commandId, caller, body(claimed.held)).pipe(
          Effect.onExit((exit) =>
            Exit.isSuccess(exit)
              ? exit.value._tag === "Accepted"
                ? Effect.void
                : claims.release(claimed.held)
              : Cause.hasInterrupts(exit.cause)
                ? Effect.void
                : claims.release(claimed.held),
          ),
        );
      });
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
      send: (input, caller) =>
        // A crewmate's chat takes a person's message through its crew (`zerops.crew.command`),
        // which routes it to the crewmate's task; never straight into its conversation.
        Effect.andThen(
          unfitContext(input),
          conversations.state(input.conversationId).pipe(
            Effect.map((state) => state.agent?.profile.kind === "crewmate"),
            Effect.orElseSucceed(() => false),
            Effect.flatMap((crewmate) =>
              crewmate && protocolRefusal(input.protocol) === undefined
                ? Effect.succeed<EngineCallResult>({
                    _tag: "Rejected",
                    rejection: { reason: "unknown", detail: CREWMATE_SENDS },
                  })
                : withPictures(
                    input.protocol,
                    input.conversationId,
                    input.commandId,
                    caller,
                    input.attachments ?? [],
                    (claimed) => ({
                      _tag: "Send",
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
                      ...(input.interactionMode === undefined || input.interactionMode === "unknown"
                        ? {}
                        : { interactionMode: input.interactionMode }),
                      ...(input.locale === undefined ? {} : { locale: input.locale }),
                      from: sendFrom(input),
                    }),
                  ),
            ),
          ),
        ),
      stop: (input, caller) =>
        command(input.protocol, input.conversationId, input.commandId, caller, {
          _tag: "Stop",
          ...(input.runId === undefined ? {} : { runId: input.runId }),
        }),
      continue: (input, caller) =>
        command(input.protocol, input.conversationId, input.commandId, caller, {
          _tag: "Continue",
        }),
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
          input.protocol,
          input.conversationId,
          input.commandId,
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
                        : answer.kind === "mirror"
                          ? {
                              outcome: answer.outcome,
                              ...(answer.url === undefined ? {} : { url: answer.url }),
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
                answer.kind === "board"
                  ? ""
                  : input.summary,
            };
          },
        );
      },
      dismiss: (input, caller) =>
        command(input.protocol, input.conversationId, input.commandId, caller, {
          _tag: "Dismiss",
          requestId: input.requestId,
        }),
      // Pictures are claimed into the asset store as a send's are, before the engine is told.
      steer: (input, caller) =>
        Effect.andThen(
          unfitContext(input),
          withPictures(
            input.protocol,
            input.conversationId,
            input.commandId,
            caller,
            input.attachments ?? [],
            (claimed) => ({
              _tag: "Steer",
              runId: input.runId,
              text: input.text,
              ...(input.context == null ? {} : { context: input.context }),
              ...(input.attachments === undefined
                ? {}
                : {
                    attachments: claimed as ReadonlyArray<ChatImageAttachment | ChatFileAttachment>,
                  }),
              ...(input.about === undefined ? {} : { about: input.about }),
            }),
          ),
        ),
      switchModel: (input, caller) =>
        command(input.protocol, input.conversationId, input.commandId, caller, {
          _tag: "SwitchModel",
          model: input.model,
          ...(input.options === undefined ? {} : { options: input.options }),
        }),
      setArchived: (input, caller) =>
        command(input.protocol, input.conversationId, input.commandId, caller, {
          _tag: input.archived ? "Archive" : "Unarchive",
        }),
      setRuntimeMode: (input, caller) =>
        command(input.protocol, input.conversationId, input.commandId, caller, {
          _tag: "SetRuntimeMode",
          runtimeMode: input.runtimeMode,
        }),
      // The instance names its driver, and whether its sessions resume the current agent's.
      assignAgent: (input, caller) =>
        Effect.gen(function* () {
          const refused = protocolRefusal(input.protocol);
          if (refused !== undefined) {
            return { _tag: "Unserved", unserved: refused } satisfies EngineCallResult;
          }
          const next = yield* instanceOf(input.instanceId);
          if (next === null) {
            return {
              _tag: "Rejected",
              rejection: {
                reason: "unknown",
                detail: `This Mate has no agent '${input.instanceId}' set up.`,
              },
            } satisfies EngineCallResult;
          }
          const current = yield* conversations
            .state(input.conversationId)
            .pipe(Effect.map((state) => state.agent));
          const was =
            current === null || current.instanceId === input.instanceId
              ? null
              : yield* instanceOf(current.instanceId);
          return yield* command(input.protocol, input.conversationId, input.commandId, caller, {
            _tag: "ChooseAgent",
            instanceId: input.instanceId,
            driver: next.driver,
            model: input.model,
            ...(input.options === undefined ? {} : { options: input.options }),
            resumes:
              was !== null &&
              was.driver === next.driver &&
              was.continuationKey === next.continuationKey,
          });
        }).pipe(Effect.catch(wireError(UNTAKEN))),
    } satisfies EngineWireShape;
  });
