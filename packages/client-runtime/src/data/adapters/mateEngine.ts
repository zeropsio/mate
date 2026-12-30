/**
 * A Mate engine conversation's subscription (`subscribeEngineConversation`) into the account: its
 * window snapshot, then each commit's changes, delivered atomically across the header, runs, items
 * and requests; streamed text into the live registry, never the store. A cursor per conversation
 * (`{epoch, origin, seq}`) resumes it after a drop or a release; a gap resubscribes from it; a
 * reset, another sequence space or an epoch from the past forget what was held first. The last
 * release keeps the conversation for {@link ENGINE_FORGET_AFTER_MS}, the most recent
 * {@link ENGINE_KEPT_RELEASED} of them; then it is forgotten. An authoritative denial forgets it at
 * once.
 *
 * @module data/adapters/mateEngine
 */
import {
  ENGINE_WIRE_BUDGETS,
  EnvironmentAuthorizationError,
  MATE_ENGINE_PROTOCOLS,
  WS_METHODS,
  type ConversationHeader,
  type EngineConversationFrame,
  type EnvironmentId,
  type EngineCursor,
  type EngineDetail,
  type EnginePage,
  type EngineRowsFrame,
  type Item,
  type Request,
  type RunRecord,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../connection/supervisor.ts";
import { request } from "../../rpc/client.ts";
import type { RpcSession } from "../../rpc/session.ts";

import { CLOSED_CARD_RESULT_TOOLS } from "../../zerops/model/operations.ts";
import type { EngineLiveText } from "../engineLive.ts";
import {
  engineConversationId,
  engineConversationLink,
  engineConversationScopes,
  engineEarlierScope,
  engineFactId,
  engineRowsLink,
  engineRowsScope,
  type EngineConversationKey,
  type EngineSpanValue,
} from "../families/mateEngine.ts";
import type { FamilyValues, LinkKey, Revision, ScopeKey } from "../model.ts";
import { streamOf, type Row } from "../reducer.ts";
import { earlierOf } from "../projections/mateEngine.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";
import { superviseLink } from "../supervisor.ts";
import { openTiming } from "../../zerops/openTiming.ts";
import { failureWords } from "@t3tools/shared/failureWords";

/**
 * How long a released conversation is kept, so a return resubscribes from its cursor and takes
 * only the changes since, painting what it held meanwhile, instead of reading it again whole (a
 * Mate's conversation read whole measured 1.88 MB). Bounded by {@link ENGINE_KEPT_RELEASED}.
 */
export const ENGINE_FORGET_AFTER_MS = 30 * 60 * 1_000;

/**
 * How many released conversations are kept at once; leaving one more forgets the one left longest
 * ago. A kept conversation is its window and the run pages its cards read, a few hundred KB to
 * ~1.5 MB of JSON, so the bound keeps an all-day tab within ~12 MB of conversations nobody shows,
 * the few read ahead of an opening included.
 */
export const ENGINE_KEPT_RELEASED = 8;

/**
 * How many pages of what a finished run's result draws from it reads before its card is drawn. A
 * page is up to the wire's `runPageItems`.
 */
const ENGINE_RUN_PAGES = 5;

/** Where a page of a run is read from: before a sequence, after one, or its newest. */
export interface RunPageAt {
  readonly before?: number;
  readonly after?: number;
  readonly only?: "outcome";
  /** With `only`: the tools whose results it reads (`CLOSED_CARD_RESULT_TOOLS`). */
  readonly tools?: ReadonlyArray<string>;
  /** With `only`: each result as its facts (`RunSummary.cards`), its whole read as its card opens. */
  readonly facts?: boolean;
}

/** What a finished run's closed card draws its result from, as its run's summary brought it. */
interface SentOutcome {
  readonly items: ReadonlyArray<Item>;
  readonly requests: ReadonlyArray<Request>;
  /** Its run holds outcome items after the last of these: they are read from there. */
  readonly more: boolean;
}

/** What a run's summary brought of its closed card (`cards`); undefined: its run is read. */
const sentOutcome = ({ summary: { cards } }: RunRecord): SentOutcome | undefined =>
  cards === undefined || (cards.more && cards.items.length === 0)
    ? undefined
    : { items: cards.items, requests: [], more: cards.more };

/** How many runs read their missing items at once. */
const RUN_READS_AT_ONCE = 4;

/** The engine's wire as this adapter reads it; the transport and its session are the wire's. */
export interface EngineConversationWire {
  readonly subscribe: (
    key: EngineConversationKey,
    after: EngineCursor | null,
  ) => Stream.Stream<EngineConversationFrame, StreamFault>;
  readonly subscribeRows: (environmentId: string) => Stream.Stream<EngineRowsFrame, StreamFault>;
  /** Older run groups, before the run of `beforeOrdinal`: their runs, words, answers, requests. */
  readonly readEarlier: (
    key: EngineConversationKey,
    beforeOrdinal: number,
  ) => Effect.Effect<EnginePage, StreamFault>;
  /**
   * A run's items: its newest page, the page `before` a sequence, the oldest page `after` one;
   * `only: "outcome"` reads just what its closed card draws its result from.
   */
  readonly readRun: (
    key: EngineConversationKey,
    runId: string,
    at: RunPageAt,
  ) => Effect.Effect<EnginePage, StreamFault>;
  /**
   * An item's part from byte `from` on, as much as one answer carries (`engine.readDetail`): a cut
   * message, a thought or a call's result.
   */
  readonly readDetail: (
    key: EngineConversationKey,
    itemId: string,
    part: string,
    from: number,
  ) => Effect.Effect<EngineDetail, StreamFault>;
  /** A height this client laid a published page out at (`engine.recordPageHeight`). */
  readonly recordPageHeight?: (
    key: EngineConversationKey,
    itemId: string,
    width: number,
    height: number,
  ) => Effect.Effect<void, StreamFault>;
  /** The person began writing: the agent starts its session (`engine.prepareSession`). */
  readonly prepareSession?: (
    key: EngineConversationKey,
    commandId: string,
  ) => Effect.Effect<void, StreamFault>;
  /**
   * The Mate's access as its connection learns it: a fault, or `null` each time it connects (a new
   * session, or the network back under the old one), verified again.
   */
  readonly watch?: (
    environmentId: string,
    receive: (fault: StreamFault | null) => void,
  ) => Effect.Effect<void>;
}

const isAuthorization = Schema.is(EnvironmentAuthorizationError);

/** A failure of the wire's call, classified: the account's rules decide what follows. */
function classifyEngineFailure(cause: Cause.Cause<unknown>): StreamFault {
  const error = Cause.findErrorOption(cause);
  if (Option.isSome(error)) {
    const value = error.value;
    if (typeof value === "object" && value !== null && "outcome" in value)
      return value as StreamFault;
    if (isAuthorization(value)) return { outcome: "authoritative-denial", message: value.message };
  }
  // A frame that failed to decode ends only its own subscription, the socket staying open: the
  // link's backoff retries it, and the person reads why in words, not the schema's report.
  if (cause.reasons.some((reason) => reason._tag === "Die" && Schema.isSchemaError(reason.defect)))
    return { outcome: "transient", message: UNREADABLE_FRAME, defect: true };
  const squashed = Cause.squash(cause);
  return {
    outcome: "transient",
    message: failureWords(squashed, String(squashed)),
  };
}

const UNREADABLE_FRAME = "The Mate sent data this client could not read.";

/** The refusal an `unserved` frame is: the update route, or a Mate whose conversation is on V1. */
const unservedFault = (unserved: {
  readonly reason: string;
  readonly message: string;
}): StreamFault => ({
  outcome: "definitive-refusal",
  code: unserved.reason === "protocol" ? "update" : "not-on-engine",
  message: unserved.message,
});

/** The highest protocol this build and the Mate both speak; `null` when they share none. */
export function engineProtocol(served: ReadonlyArray<number> | number | undefined): number | null {
  const theirs = typeof served === "number" ? [served] : (served ?? []);
  const shared = MATE_ENGINE_PROTOCOLS.filter((protocol) => theirs.includes(protocol));
  return shared.length === 0 ? null : Math.max(...shared);
}

const PROTOCOL = Math.max(...MATE_ENGINE_PROTOCOLS);

/** The engine's wire over the Mate's own socket: each call on its current session. */
export function makeEngineConversationWire(
  registry: EnvironmentRegistry["Service"],
): EngineConversationWire {
  const onSession = <A, E>(
    environmentId: string,
    open: (client: RpcSession["client"]) => Stream.Stream<A, E>,
  ): Stream.Stream<A, StreamFault> =>
    registry
      .followStream(
        environmentId as EnvironmentId,
        Stream.unwrap(
          Effect.map(EnvironmentSupervisor, (supervisor) =>
            SubscriptionRef.changes(supervisor.session).pipe(
              Stream.filter(Option.isSome),
              Stream.take(1),
              Stream.flatMap((session) => open(session.value.client)),
            ),
          ),
        ),
      )
      .pipe(Stream.catchCause((cause) => Stream.fail(classifyEngineFailure(cause))));
  return {
    subscribe: (key, after) =>
      onSession(key.environmentId, (client) =>
        client[WS_METHODS.subscribeEngineConversation]({
          protocol: PROTOCOL,
          conversationId: key.conversationId as never,
          ...(after === null ? {} : { after }),
        }),
      ),
    subscribeRows: (environmentId) =>
      onSession(environmentId, (client) =>
        client[WS_METHODS.subscribeEngineRows]({ protocol: PROTOCOL }),
      ),
    readEarlier: (key, beforeOrdinal) =>
      registry
        .run(
          key.environmentId as EnvironmentId,
          request(WS_METHODS.engineReadEarlier, {
            protocol: PROTOCOL,
            conversationId: key.conversationId as never,
            beforeOrdinal,
          }),
        )
        .pipe(Effect.catchCause((cause) => Effect.fail(classifyEngineFailure(cause)))),
    readRun: (key, runId, at) =>
      registry
        .run(
          key.environmentId as EnvironmentId,
          request(WS_METHODS.engineReadRun, {
            protocol: PROTOCOL,
            conversationId: key.conversationId as never,
            runId: runId as never,
            ...(at.before === undefined ? {} : { beforeSeq: at.before }),
            ...(at.after === undefined ? {} : { afterSeq: at.after }),
            ...(at.only === undefined ? {} : { only: at.only }),
            ...(at.tools === undefined ? {} : { tools: at.tools }),
            ...(at.facts === undefined ? {} : { facts: at.facts }),
          }),
        )
        .pipe(Effect.catchCause((cause) => Effect.fail(classifyEngineFailure(cause)))),
    readDetail: (key, itemId, part, from) =>
      registry
        .run(
          key.environmentId as EnvironmentId,
          request(WS_METHODS.engineReadDetail, {
            protocol: PROTOCOL,
            conversationId: key.conversationId as never,
            itemId: itemId as never,
            part,
            ...(from === 0 ? {} : { range: { from } }),
          }),
        )
        .pipe(Effect.catchCause((cause) => Effect.fail(classifyEngineFailure(cause)))),
    recordPageHeight: (key, itemId, width, height) =>
      registry
        .run(
          key.environmentId as EnvironmentId,
          request(WS_METHODS.engineRecordPageHeight, {
            protocol: PROTOCOL,
            conversationId: key.conversationId as never,
            itemId: itemId as never,
            width,
            height,
          }),
        )
        .pipe(
          Effect.asVoid,
          Effect.catchCause((cause) => Effect.fail(classifyEngineFailure(cause))),
        ),
    prepareSession: (key, commandId) =>
      registry
        .run(
          key.environmentId as EnvironmentId,
          request(WS_METHODS.enginePrepareSession, {
            protocol: PROTOCOL,
            conversationId: key.conversationId as never,
            commandId: commandId as never,
          }),
        )
        .pipe(
          Effect.asVoid,
          Effect.catchCause((cause) => Effect.fail(classifyEngineFailure(cause))),
        ),
    watch: (environmentId, receive) =>
      registry.stateChanges(environmentId as EnvironmentId).pipe(
        Stream.runForEach((state) =>
          Effect.sync(() => {
            if (
              state.phase === "blocked" &&
              state.lastFailure?._tag === "ConnectionBlockedError" &&
              ["authentication", "permission", "read-only", "not-found"].includes(
                state.lastFailure.reason,
              )
            )
              receive({
                outcome:
                  state.lastFailure.reason === "authentication"
                    ? "access-unverified"
                    : "authoritative-denial",
                message: state.lastFailure.message,
              });
            else if (state.phase === "connected") receive(null);
          }),
        ),
        Effect.catch(() =>
          Effect.sync(() =>
            receive({
              outcome: "authoritative-denial",
              message: "This Mate is no longer registered.",
            }),
          ),
        ),
      ),
  };
}

const RESUBSCRIBE = Symbol("resubscribe");
type Resubscribe = typeof RESUBSCRIBE;

type Records = Extract<EngineConversationFrame, { type: "changes" }>;

type Window = Extract<EngineConversationFrame, { type: "snapshot" }>["window"];

/** A frame's records as rows: each stamped with the epoch it was served in and its own `rev`. */
function rowsOf(
  key: EngineConversationKey,
  epoch: number,
  frame: Pick<Records, "runs" | "items" | "requests"> & {
    readonly header?: Records["header"];
    readonly head: number;
  },
  window: Window | undefined,
): ReadonlyArray<Row> {
  const { environmentId } = key;
  const revision = (seq: number): Revision => ({
    kind: "mate-conversation",
    environmentId,
    epoch,
    seq,
  });
  const rows: Row[] = [];
  if (frame.header !== undefined && window !== undefined)
    rows.push({
      family: "mateEngineConversation",
      id: engineConversationId(key),
      value: { environmentId, header: frame.header, window },
      revision: revision(frame.head),
    });
  for (const run of frame.runs) {
    // Its closed cards are drawn as its items (`wholeRuns`): the run keeps none of them.
    const { cards: _cards, ...summary } = run.summary;
    rows.push({
      family: "mateEngineRun",
      id: engineFactId(environmentId, run.id),
      value: { ...run, summary, environmentId },
      revision: revision(run.rev),
    });
  }
  for (const item of frame.items)
    rows.push({
      family: "mateEngineItem",
      id: engineFactId(environmentId, item.id),
      value: { ...item, environmentId },
      // A call's facts (a closed card's) are older than its whole at the same `rev`: the whole,
      // read as its card opens, replaces them, and they never replace it.
      revision: revision(
        item.kind === "call" && item.cut?.part === "facts" ? item.rev - 1 : item.rev,
      ),
    });
  for (const request of frame.requests)
    rows.push({
      family: "mateEngineRequest",
      id: engineFactId(environmentId, request.id),
      value: { ...request, environmentId },
      revision: revision(request.rev),
    });
  return rows;
}

interface Held {
  count: number;
  stop: () => void;
  retry: () => void;
  recover: () => void;
  /** Its transport is back: a retry it waits out is tried now; a refusal stays. */
  resume: () => void;
  fault: (fault: StreamFault) => void;
}

/**
 * One held link: its supervisor runs while any holder holds it; the last release starts `grace`,
 * after which `expire` runs; a hold inside it cancels it.
 */
function makeLinks(options: {
  readonly store: AccountStore;
  readonly keptReleased: number;
  readonly setTimer: (callback: () => void, delayMs: number) => unknown;
  readonly clearTimer: (handle: unknown) => void;
}) {
  const held = new Map<LinkKey, Held>();
  /** Released links still kept, the one left longest ago first. */
  const expiring = new Map<LinkKey, { readonly timer: unknown; readonly expire: () => void }>();
  let closed = false;
  const hold = (
    link: LinkKey,
    scopes: ReadonlyArray<ScopeKey>,
    attempt: () => Effect.Effect<never, StreamFault>,
    release: { readonly graceMs: number; readonly expire: () => void } | null,
  ) => {
    if (closed) return () => {};
    const kept = expiring.get(link);
    if (kept !== undefined) {
      options.clearTimer(kept.timer);
      expiring.delete(link);
    }
    let entry = held.get(link);
    if (entry === undefined) {
      // A fault told to the attempt under way ends it; told with none under way, it is the next
      // attempt's own check (the Mate's access) that decides, never a stale fault.
      let current: Deferred.Deferred<never, StreamFault> | null = null;
      const supervisor = Effect.runSync(
        superviseLink({
          key: link,
          scopes,
          store: options.store,
          attempt: () =>
            Effect.gen(function* () {
              const told = yield* Deferred.make<never, StreamFault>();
              current = told;
              return yield* Effect.raceFirst(attempt(), Deferred.await(told));
            }).pipe(
              Effect.ensuring(
                Effect.sync(() => {
                  current = null;
                }),
              ),
            ),
          repairSession: Effect.fail({
            outcome: "definitive-refusal",
            message: "Reconnect this Mate to verify access.",
          }),
        }),
      );
      const fiber = Effect.runFork(supervisor.run);
      entry = {
        count: 0,
        stop: () => {
          Effect.runSync(supervisor.release);
          void Effect.runFork(Fiber.interrupt(fiber));
        },
        retry: () => void Effect.runFork(supervisor.signal("manual-retry")),
        recover: () => void Effect.runFork(supervisor.signal("input-changed")),
        resume: () => void Effect.runFork(supervisor.signal("resume")),
        fault: (fault) => {
          if (current !== null) Deferred.doneUnsafe(current, Exit.fail(fault));
        },
      };
      held.set(link, entry);
    }
    const active = entry;
    active.count++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--active.count > 0) return;
      active.stop();
      held.delete(link);
      if (release === null || closed) return;
      expiring.set(link, {
        timer: options.setTimer(() => {
          expiring.delete(link);
          if (!closed && !held.has(link)) release.expire();
        }, release.graceMs),
        expire: release.expire,
      });
      for (const [oldest, entry] of expiring) {
        if (expiring.size <= options.keptReleased) break;
        options.clearTimer(entry.timer);
        expiring.delete(oldest);
        entry.expire();
      }
    };
  };
  return {
    hold,
    held: (link: LinkKey) => held.get(link),
    close: () => {
      closed = true;
      for (const entry of held.values()) entry.stop();
      held.clear();
      for (const { timer } of expiring.values()) options.clearTimer(timer);
      expiring.clear();
    },
  };
}

export function makeMateEngineConversations(options: {
  readonly store: AccountStore;
  readonly wire: EngineConversationWire;
  readonly live: EngineLiveText;
  readonly forgetAfterMs?: number;
  readonly setTimer: (callback: () => void, delayMs: number) => unknown;
  readonly clearTimer: (handle: unknown) => void;
}) {
  const { store, wire, live } = options;
  const links = makeLinks({ ...options, keptReleased: ENGINE_KEPT_RELEASED });
  const cursors = new Map<string, EngineCursor>();
  /**
   * The runs a snapshot left to draw after its `synchronized` whose draw had not ended when its
   * subscription ended, by conversation: read once the next one synchronizes.
   */
  const unserved = new Map<string, ReadonlyArray<RunRecord>>();
  /** Every conversation held or kept, by environment: whom a denial forgets. */
  const known = new Map<string, Map<string, EngineConversationKey>>();
  const watches = new Map<string, Fiber.Fiber<void>>();
  const withheld = new Map<string, StreamFault>();
  let closed = false;

  const now = () => Effect.runSync(Clock.currentTimeMillis);
  const signal = (key: LinkKey | ScopeKey, event: StreamEvent) =>
    store.dispatch({ kind: "stream", key, now: now(), event });
  /** The pages asked for and not here yet, by the conversation each is of. */
  const reads = new Map<Fiber.Fiber<unknown>, string>();
  const reading = (key: EngineConversationKey, fiber: Fiber.Fiber<unknown>) => {
    reads.set(fiber, engineConversationId(key));
    fiber.addObserver(() => reads.delete(fiber));
  };
  /** A conversation forgotten, or let go for good, takes no page asked for before. */
  const endReads = (id: string | null) => {
    for (const [fiber, of] of [...reads])
      if (id === null || of === id) void Effect.runFork(Fiber.interrupt(fiber));
  };
  /** The order this tab heard live gauges in: a later one replaces an earlier one. */
  let heard = 0;

  /** A run's span as a row: the order this tab heard it in orders it. */
  const spanRow = (key: EngineConversationKey, span: Omit<EngineSpanValue, "environmentId">) =>
    ({
      family: "mateEngineSpan",
      id: engineFactId(key.environmentId, span.runId),
      value: { ...span, environmentId: key.environmentId },
      revision: { kind: "mate-link", sequence: ++heard },
    }) satisfies Row;

  /**
   * What the runs a frame or a page carries lack of their own items, before they are drawn. A
   * card's closed face needs none of its run's items but what its result draws from: its worked
   * line counts its effort from the run's summary. So a finished run that made calls reads just
   * those (`only: "outcome"`, one page however long the run, up to `ENGINE_RUN_PAGES`) — of its
   * calls' results only those of the tools a closed card draws (`CLOSED_CARD_RESULT_TOOLS`); a
   * server before them reads every result, drawn the same — and a live
   * one reads nothing — the window carries its newest items, under the lines its card opens on.
   * Each such run says what stretch of its lines it holds (`mateEngineSpan`): a finished one none
   * until its card opens, a live one from its earliest held; the rest are read a page at a time
   * as its card opens and scrolls (`readRunPage`). A read that fails leaves the run with what it
   * holds, its span all the same. A finished run already read from its start keeps its span (its
   * pages stay held across a resubscribe), and reads nothing again. Nor does a run whose closed
   * cards came whole with it (`sent`, its summary's `cards`): a conversation opens on
   * the one answer, never a read a run and a read a long result after it (measured on a three-run
   * window: 10 requests in two more round trips). A run whose cards end with `more` (`cardsBytes`
   * ran out in it) is read on from the last item they brought, and one
   * with none from its start, so a card draws from the same items whichever way they came.
   */
  const wholeRuns = (
    key: EngineConversationKey,
    runs: ReadonlyArray<RunRecord>,
    items: ReadonlyArray<Item>,
    sent?: ReadonlyMap<string, SentOutcome>,
    following?: ReadonlySet<string>,
  ): Effect.Effect<{
    readonly items: ReadonlyArray<Item>;
    readonly requests: ReadonlyArray<Request>;
    readonly spans: ReadonlyArray<Omit<EngineSpanValue, "environmentId">>;
    /** The runs of `following` it lacks items of: drawn after the snapshot. */
    readonly later: ReadonlyArray<string>;
  }> =>
    Effect.gen(function* () {
      const read = readsOfState(store.state());
      const lacking = runs.flatMap((run) => {
        const held = heldOf(key, run, items);
        return held.size < run.summary.items ? [{ run, held }] : [];
      });
      if (lacking.length === 0) return { items: [], requests: [], spans: [], later: [] };
      const found = yield* Effect.forEach(
        lacking,
        ({ run, held }) =>
          Effect.gen(function* () {
            const span = (from: number | null, to: number | null) => ({
              conversationId: key.conversationId,
              runId: run.id,
              from,
              to,
              reading: null,
            });
            if (run.end === null) {
              // Held from its live tail: the oldest work among the newest items a window carries. A
              // window also pins messages, requests and published pages however old, and one over
              // its budget drops tail work between them: a span from a pinned one would claim that
              // work held, and it would never be read.
              const lines = [...held.values()]
                .sort((a, b) => b.seq - a.seq)
                .slice(0, ENGINE_WIRE_BUDGETS.liveTailItems)
                .filter(
                  (item) =>
                    item.kind !== "person" &&
                    item.kind !== "note" &&
                    item.kind !== "request" &&
                    !(item.kind === "call" && item.result?.page !== undefined),
                );
              const from =
                lines.length === 0
                  ? (run.summary.lastItemSeq ?? 0) + 1
                  : Math.min(...lines.map((item) => item.seq));
              return { items: [], requests: [], spans: [span(from, null)], later: [] };
            }
            // Read from its start before (a resubscribe to the same sequence space; a reset or
            // another space forgot it): what it read stays held, so its card keeps its pages.
            const kept = read.fact("mateEngineSpan", engineFactId(key.environmentId, run.id));
            if (kept.kind === "known" && kept.value.from === null)
              return { items: [], requests: [], spans: [span(null, kept.value.to)], later: [] };
            // Its outcome is read as the snapshot is drawn, and said unread until it lands.
            if (following?.has(run.id))
              return {
                items: [],
                requests: [],
                spans: [{ ...span(null, 0), outcomeUnread: true as const }],
                later: [run.id],
              };
            return {
              ...(yield* outcomeItems(key, run, held, sent?.get(run.id))),
              spans: [span(null, 0)],
              later: [],
            };
          }),
        { concurrency: RUN_READS_AT_ONCE },
      );
      return {
        items: found.flatMap((run) => run.items),
        requests: found.flatMap((run) => run.requests),
        spans: found.flatMap((run) => run.spans),
        later: found.flatMap((run) => run.later),
      };
    });

  /** A run's items `items` carries and the store holds, by id. */
  const heldOf = (key: EngineConversationKey, run: RunRecord, items: ReadonlyArray<Item>) => {
    const read = readsOfState(store.state());
    const held = new Map<string, Item>(
      items.flatMap((item) => (item.runId === run.id ? [[item.id as string, item]] : [])),
    );
    for (const id of read.index("engineItemsOfRun", engineFactId(key.environmentId, run.id))) {
      const fact = read.fact("mateEngineItem", id);
      if (fact.kind === "known" && !held.has(fact.value.id)) held.set(fact.value.id, fact.value);
    }
    return held;
  };

  /**
   * What a finished run's closed card draws its result from that `held` lacks: what its
   * summary brought (`cards`), and the rest read on after its last item; with nothing sent,
   * read from the run's start when it made calls. A read that fails leaves what came.
   */
  const outcomeItems = (
    key: EngineConversationKey,
    run: RunRecord,
    held: Map<string, Item>,
    outcome: SentOutcome | undefined,
  ) =>
    Effect.gen(function* () {
      const items: Item[] = [];
      const requests: Request[] = [];
      if (outcome !== undefined) {
        for (const item of outcome.items)
          if (!held.has(item.id)) {
            held.set(item.id, item);
            items.push(item);
          }
        requests.push(...outcome.requests);
      }
      if (outcome === undefined ? Object.keys(run.summary.calls).length > 0 : outcome.more)
        yield* Effect.gen(function* () {
          let after = Math.max(0, ...(outcome?.items ?? []).map((item) => item.seq));
          for (let page = 0; page < ENGINE_RUN_PAGES; page++) {
            const answer = yield* wire.readRun(key, run.id, {
              after,
              only: "outcome",
              tools: CLOSED_CARD_RESULT_TOOLS,
              facts: true,
            });
            if (answer._tag !== "Page") return;
            for (const item of answer.items)
              if (!held.has(item.id)) {
                held.set(item.id, item);
                items.push(item);
              }
            requests.push(...answer.requests);
            if (!answer.more || answer.items.length === 0) return;
            after = Math.max(...answer.items.map((item) => item.seq));
          }
        }).pipe(Effect.orElseSucceed(() => undefined));
      return { items, requests };
    });

  /** A thought held only by its preview: the rest is read on demand, as the import kept it. */
  const cutThought = (item: Item) =>
    item.kind === "thought" && !item.streaming && item.preview.length < item.length;
  /** A message the wire cut to its budget: its words are read whole before it is drawn. */
  const cutMessage = (item: Item) =>
    (item.kind === "note" || item.kind === "person") && item.cut?.part === "text";

  /** A message's words, answer by answer to their end; null where one of the answers is missing. */
  const wholeWords = (key: EngineConversationKey, itemId: string) =>
    Effect.gen(function* () {
      let words = "";
      for (let from = 0; ;) {
        const detail = yield* wire.readDetail(key, itemId, "text", from);
        if (detail._tag !== "Detail" || detail.from !== from) return null;
        words += detail.text;
        if (detail.to >= detail.total) return words;
        if (detail.to <= from) return null;
        from = detail.to;
      }
    });

  /**
   * Items as a card draws them: a call's result the wire cut (a document its card decodes whole)
   * read back whole first; one whose whole cannot be read says it was too long, as V1's does. A
   * thought longer than its preview is read whole too, as V1 holds its reasoning; one that cannot
   * be keeps its preview. A message the wire cut is read whole too; one whose whole cannot be
   * read keeps what came.
   */
  const wholeResults = (
    key: EngineConversationKey,
    items: ReadonlyArray<Item>,
  ): Effect.Effect<ReadonlyArray<Item>> =>
    items.some(
      (item) =>
        (item.kind === "call" && item.cut?.part === "result") ||
        cutThought(item) ||
        cutMessage(item),
    )
      ? Effect.forEach(
          items,
          (item): Effect.Effect<Item> => {
            if (cutMessage(item) && (item.kind === "note" || item.kind === "person"))
              return wholeWords(key, item.id).pipe(
                Effect.map((text): Item => {
                  if (text === null) return item;
                  const { cut: _cut, ...uncut } = item;
                  return { ...uncut, text };
                }),
                Effect.orElseSucceed(() => item),
              );
            if (cutThought(item) && item.kind === "thought")
              return wire.readDetail(key, item.id, "detail", 0).pipe(
                Effect.map((detail): Item =>
                  detail._tag === "Detail" && detail.from === 0 && detail.to === detail.total
                    ? { ...item, preview: detail.text }
                    : item,
                ),
                Effect.orElseSucceed(() => item),
              );
            if (item.kind !== "call" || item.cut?.part !== "result" || item.result === undefined)
              return Effect.succeed(item);
            const { cut: _cut, ...uncut } = item;
            const result = item.result;
            const tooLong: Item = { ...uncut, result: { ...result, truncated: true } };
            return wire.readDetail(key, item.id, "result", 0).pipe(
              Effect.map((detail): Item =>
                detail._tag === "Detail" && detail.from === 0 && detail.to === detail.total
                  ? { ...uncut, result: { ...result, resultText: detail.text } }
                  : tooLong,
              ),
              Effect.orElseSucceed(() => tooLong),
            );
          },
          { concurrency: RUN_READS_AT_ONCE },
        )
      : Effect.succeed(items);

  const forget = (key: EngineConversationKey) => {
    cursors.delete(engineConversationId(key));
    endReads(engineConversationId(key));
    unserved.delete(engineConversationId(key));
    live.forget(key);
    store.dispatch({ kind: "forget", scopes: Object.values(engineConversationScopes(key)) });
  };

  const receiveAccess = (environmentId: string, fault: StreamFault | null) => {
    if (closed) return;
    const conversations = [...(known.get(environmentId)?.values() ?? [])];
    if (fault === null) {
      if (withheld.delete(environmentId)) {
        links.held(engineRowsLink(environmentId))?.retry();
        for (const key of conversations) links.held(engineConversationLink(key))?.retry();
        return;
      }
      // Connected again, as the transport skips its own wait on its return: every link of the
      // Mate's that waits out a retry tries now. Kara's rows slept out the rest of a 60 s rung
      // after a lost socket while its freshly held conversation opened at once, and the card at the
      // turn's foot listed a helper its records had already closed.
      links.held(engineRowsLink(environmentId))?.resume();
      for (const key of conversations) links.held(engineConversationLink(key))?.resume();
      return;
    }
    withheld.set(environmentId, fault);
    for (const key of conversations) {
      if (fault.outcome === "authoritative-denial") forget(key);
      links.held(engineConversationLink(key))?.fault(fault);
    }
  };

  const attempt = (key: EngineConversationKey) =>
    Effect.gen(function* () {
      const access = withheld.get(key.environmentId);
      if (access !== undefined) return yield* Effect.fail(access);
      const link = engineConversationLink(key);
      const scopes = Object.values(engineConversationScopes(key));
      const id = engineConversationId(key);
      for (;;) {
        signal(link, { kind: "handshake" });
        for (const scope of scopes) {
          signal(scope, { kind: "attempt" });
          signal(scope, { kind: "handshake" });
        }
        const generations = scopes.map((scope) => ({
          scope,
          generation: streamOf(store.state(), scope).generation,
        }));
        /** The runs drawn after its snapshot whose draw has not ended. */
        const following = new Map<string, RunRecord>();
        /** The outcomes' draws run here, beside the frames: a read of a run, up to its pages of
         * round trips, held every frame after it (live text, changes) while it was in line. */
        const drawing = yield* Scope.make();
        const reads = yield* Semaphore.make(RUN_READS_AT_ONCE);
        /** A snapshot or a reset begins another era: a draw begun before it keeps nothing. */
        let era = 0;
        /** The header of a split commit's first part, until the part that moves the cursor. */
        let splitHeader: { readonly from: number; readonly header: ConversationHeader } | undefined;
        /** An item whose record arrives whole drops its streamed text, settle frame or not. */
        const settleClosed = (items: ReadonlyArray<Item>) => {
          for (const item of items)
            if (
              ((item.kind === "note" || item.kind === "thought") && !item.streaming) ||
              (item.kind === "call" && item.state !== "running")
            )
              live.settle(key, item.id);
        };
        const deliver = (rows: ReadonlyArray<Row>, reset: boolean) =>
          store.dispatch({
            kind: "delivery",
            via: "mate-direct",
            scopes: generations,
            reset,
            ...(reset ? { partial: true } : {}),
            rows,
            removals: [],
          });
        /** A finished run's outcome, drawn beside the frames; the run stays `following` until
         * it is drawn, so a subscription that ends meanwhile hands it to the next (`unserved`).
         * Its span stops saying it unread (`outcomeUnread`) with the items it drew. Started at
         * once: its read leaves before the drawing of what came with it. */
        const drawOutcome = (run: RunRecord, outcome: SentOutcome | undefined) => {
          const began = era;
          return Effect.gen(function* () {
            const got = yield* outcomeItems(key, run, heldOf(key, run, []), outcome);
            const items = yield* wholeResults(key, got.items);
            const at = cursors.get(id);
            if (began !== era) return;
            // A denial told while the run was read keeps nothing of it either.
            if (closed || withheld.has(key.environmentId) || at === undefined) return;
            following.delete(run.id);
            const spanId = engineFactId(key.environmentId, run.id);
            const held = readsOfState(store.state()).fact("mateEngineSpan", spanId);
            const read =
              held.kind === "known" && held.value.outcomeUnread === true
                ? (({ environmentId: _environmentId, outcomeUnread: _unread, ...span }) => [
                    spanRow(key, span),
                  ])(held.value)
                : [];
            Atom.batch(() =>
              deliver(
                [
                  ...rowsOf(
                    key,
                    at.epoch,
                    { runs: [], items, requests: got.requests, head: at.seq },
                    undefined,
                  ),
                  ...read,
                ],
                false,
              ),
            );
            settleClosed(items);
          }).pipe(
            reads.withPermits(1),
            Effect.ignore,
            Effect.forkIn(drawing, { startImmediately: true }),
            Effect.asVoid,
          );
        };
        const handle = (
          frame: EngineConversationFrame,
        ): Effect.Effect<void, StreamFault | Resubscribe> =>
          Effect.suspend((): Effect.Effect<void, StreamFault | Resubscribe> => {
            if (closed) return Effect.void;
            // Denied or unverified: nothing more of it is taken, even a frame already on its way.
            const access = withheld.get(key.environmentId);
            if (access !== undefined) return Effect.fail(access);
            const cursor = cursors.get(id);
            switch (frame.type) {
              case "snapshot": {
                if (
                  cursor !== undefined &&
                  (cursor.origin !== frame.origin || frame.epoch < cursor.epoch)
                )
                  forget(key);
                return Effect.gen(function* () {
                  const outcomes = new Map<string, SentOutcome>();
                  unserved.delete(id);
                  following.clear();
                  era++;
                  // The Mate sends each closed card's facts in its run's summary: drawn with the
                  // snapshot when whole, the rest after it, so the conversation draws on the
                  // snapshot alone, never a read before it.
                  const deferred = new Map<string, SentOutcome | undefined>();
                  for (const run of frame.runs) {
                    if (run.end === null) continue;
                    const outcome = sentOutcome(run);
                    if (outcome?.more === false) outcomes.set(run.id, outcome);
                    else if (Object.keys(run.summary.calls).length > 0)
                      deferred.set(run.id, outcome);
                  }
                  const lacked = yield* wholeRuns(
                    key,
                    frame.runs,
                    frame.items,
                    outcomes,
                    new Set(deferred.keys()),
                  );
                  const runsById = new Map(frame.runs.map((run) => [run.id as string, run]));
                  const items = yield* wholeResults(key, [...frame.items, ...lacked.items]);
                  // A denial told while the runs were read keeps nothing of this frame either.
                  if (closed || withheld.has(key.environmentId)) return;
                  const whole = {
                    ...frame,
                    items,
                    requests: [...frame.requests, ...lacked.requests],
                  };
                  Atom.batch(() =>
                    deliver(
                      [
                        ...rowsOf(key, frame.epoch, whole, frame.window),
                        ...lacked.spans.map((span) => spanRow(key, span)),
                      ],
                      true,
                    ),
                  );
                  settleClosed(whole.items);
                  cursors.set(id, { epoch: frame.epoch, origin: frame.origin, seq: frame.head });
                  // What its cards did not carry whole is read now, beside the drawing of the
                  // rest, never after the opening's catch-up and `synchronized`.
                  for (const runId of lacked.later) {
                    const run = runsById.get(runId);
                    if (run === undefined || !deferred.has(runId)) continue;
                    following.set(run.id, run);
                    yield* drawOutcome(run, deferred.get(runId));
                  }
                });
              }
              case "changes": {
                if (cursor === undefined || frame.from !== cursor.seq)
                  return Effect.fail(RESUBSCRIBE);
                const held = store.state().facts.get(`mateEngineConversation:${id}`)?.content;
                const window =
                  held?.kind === "value"
                    ? (held.value as FamilyValues["mateEngineConversation"]).window
                    : undefined;
                // A split commit's parts share `from`; all but the last say `to = from`, and only the
                // first carries the header. Its sequence is the commit's, so it is held until the
                // part that moves the cursor names it.
                const header =
                  frame.to === frame.from
                    ? undefined
                    : (frame.header ??
                      (splitHeader?.from === frame.from ? splitHeader.header : undefined));
                splitHeader =
                  frame.to === frame.from && frame.header !== undefined
                    ? { from: frame.from, header: frame.header }
                    : frame.to === frame.from
                      ? splitHeader
                      : undefined;
                return Effect.map(wholeResults(key, frame.items), (items) => {
                  // A denial told while a cut result was read keeps nothing of this frame either.
                  if (closed || withheld.has(key.environmentId)) return;
                  Atom.batch(() =>
                    deliver(
                      rowsOf(
                        key,
                        frame.epoch,
                        {
                          runs: frame.runs,
                          items,
                          requests: frame.requests,
                          head: frame.to,
                          ...(header === undefined ? {} : { header }),
                        },
                        window,
                      ),
                      false,
                    ),
                  );
                  settleClosed(items);
                  cursors.set(id, { ...cursor, epoch: frame.epoch, seq: frame.to });
                });
              }
              case "synchronized": {
                if (cursor === undefined) return Effect.fail(RESUBSCRIBE);
                openTiming.mark({
                  kind: "synchronized",
                  environmentId: key.environmentId,
                  threadId: key.conversationId,
                });
                // A header that came alone (a restart's epoch, nothing newer) is the head's.
                if (splitHeader !== undefined) {
                  const pending = splitHeader.header;
                  splitHeader = undefined;
                  const held = store.state().facts.get(`mateEngineConversation:${id}`)?.content;
                  const window =
                    held?.kind === "value"
                      ? (held.value as FamilyValues["mateEngineConversation"]).window
                      : undefined;
                  deliver(
                    rowsOf(
                      key,
                      frame.epoch,
                      { runs: [], items: [], requests: [], head: frame.head, header: pending },
                      window,
                    ),
                    false,
                  );
                }
                cursors.set(id, { ...cursor, epoch: frame.epoch, seq: frame.head });
                Atom.batch(() => {
                  for (const scope of scopes) signal(scope, { kind: "baseline-committed" });
                  signal(link, { kind: "baseline-committed" });
                });
                // A resumed subscription draws what the last one left undrawn.
                const left = (unserved.get(id) ?? []).filter((run) => !following.has(run.id));
                unserved.delete(id);
                for (const run of left) following.set(run.id, run);
                return Effect.forEach(left, (run) => drawOutcome(run, undefined), {
                  discard: true,
                });
              }
              case "reset":
                following.clear();
                era++;
                forget(key);
                return Effect.void;
              case "live.open":
                live.open(key, frame.itemId, frame.stream, frame.text);
                return Effect.void;
              case "live.append":
                live.append(key, frame.itemId, frame.stream, frame.offset, frame.text);
                return Effect.void;
              case "live.settle":
                live.settle(key, frame.itemId);
                return Effect.void;
              case "unserved":
                return Effect.fail(unservedFault(frame));
              case "context":
              case "context.cleared":
              case "progress": {
                const held = readsOfState(store.state()).fact("mateEngineGauge", id);
                const gauge: FamilyValues["mateEngineGauge"] =
                  held.kind === "known"
                    ? held.value
                    : { environmentId: key.environmentId, usage: null, progress: {} };
                const progress = { ...gauge.progress };
                // The conversation holds no reading any more: the meter shows none.
                const cleared = frame.type === "context.cleared";
                if (frame.type === "progress") {
                  if (frame.value === null) delete progress[frame.itemId];
                  else progress[frame.itemId] = frame.value;
                }
                deliver(
                  [
                    {
                      family: "mateEngineGauge",
                      id,
                      value: {
                        ...gauge,
                        usage:
                          frame.type === "context" ? frame.usage : cleared ? null : gauge.usage,
                        progress,
                      },
                      revision: { kind: "mate-link", sequence: ++heard },
                    },
                  ],
                  false,
                );
                return Effect.void;
              }
              default:
                // Frames of a newer build: nothing this build draws.
                return Effect.void;
            }
          });
        const ended = yield* Stream.runForEach(
          wire.subscribe(key, cursors.get(id) ?? null),
          handle,
        ).pipe(
          Effect.ensuring(
            Scope.close(drawing, Exit.void).pipe(
              Effect.andThen(
                Effect.sync(() => {
                  if (following.size > 0) unserved.set(id, [...following.values()]);
                }),
              ),
            ),
          ),
          Effect.as("ended" as const),
          Effect.catch((error) =>
            error === RESUBSCRIBE ? Effect.succeed("resubscribe" as const) : Effect.fail(error),
          ),
        );
        if (ended === "resubscribe") continue;
        return yield* Effect.fail<StreamFault>({
          outcome: "transient",
          message: "The conversation's subscription ended.",
        });
      }
    }).pipe(
      Effect.tapError((fault) =>
        Effect.sync(() => {
          if (!closed && fault.outcome === "authoritative-denial") forget(key);
        }),
      ),
    );

  const watchAccess = (environmentId: string) => {
    if (watches.has(environmentId) || wire.watch === undefined) return;
    watches.set(
      environmentId,
      Effect.runFork(wire.watch(environmentId, (fault) => receiveAccess(environmentId, fault))),
    );
  };

  /**
   * A page a person asked for is the conversation's, not the subscription's it was asked under: a
   * restart in between keeps it, and what was forgotten in between asks for none (`endReads`).
   */
  const deliverPage = (key: EngineConversationKey, rows: ReadonlyArray<Row>) =>
    store.dispatch({
      kind: "delivery",
      via: "mate-direct",
      scopes: Object.values(engineConversationScopes(key)).map((scope) => ({
        scope,
        generation: streamOf(store.state(), scope).generation,
      })),
      reset: false,
      partial: true,
      rows,
      removals: [],
    });

  /**
   * Reads the run groups before the oldest held, each run whole, into the conversation's own
   * scopes; the earlier listing's stream says while it is in flight. Nothing when the oldest held
   * is the first run, a read is in flight, or the conversation has not opened.
   */
  const readEarlier = (key: EngineConversationKey): boolean => {
    if (closed || withheld.has(key.environmentId)) return false;
    const id = engineConversationId(key);
    const cursor = cursors.get(id);
    if (cursor === undefined) return false;
    const earlier = earlierOf(readsOfState(store.state()), key);
    if (earlier === null || !earlier.more) return false;
    const oldest = earlier.before;
    const scope = engineEarlierScope(key);
    const phase = streamOf(store.state(), scope).phase;
    if (phase === "connecting" || phase === "baselining") return false;
    if (phase === "idle") signal(scope, { kind: "demand", demanded: true });
    signal(scope, phase === "refused" ? { kind: "manual-retry" } : { kind: "attempt" });
    signal(scope, { kind: "handshake" });
    const beforeOrdinal = oldest;
    const fiber = Effect.runFork(
      wire.readEarlier(key, beforeOrdinal).pipe(
        Effect.flatMap((page) =>
          page._tag === "Page"
            ? Effect.gen(function* () {
                const outcomes = new Map(
                  page.runs.flatMap((run) => {
                    const outcome = sentOutcome(run);
                    return outcome === undefined ? [] : [[run.id as string, outcome] as const];
                  }),
                );
                const lacked = yield* wholeRuns(key, page.runs, page.items, outcomes);
                const items = yield* wholeResults(key, [...page.items, ...lacked.items]);
                return { page, lacked: { items, requests: lacked.requests, spans: lacked.spans } };
              })
            : Effect.fail(unservedFault(page.unserved)),
        ),
        Effect.onInterrupt(() =>
          Effect.sync(() => {
            if (closed) return;
            const fault = withheld.get(key.environmentId);
            signal(
              scope,
              fault === undefined
                ? { kind: "baseline-committed" }
                : { kind: "fault", fault, jitter: 0 },
            );
          }),
        ),
        Effect.match({
          onFailure: (fault) => {
            if (!closed) signal(scope, { kind: "fault", fault, jitter: 0 });
          },
          onSuccess: ({ page, lacked }) => {
            if (closed) return;
            // Denied or unverified while the page was read: nothing of it is kept.
            const access = withheld.get(key.environmentId);
            if (access !== undefined) {
              signal(scope, { kind: "fault", fault: access, jitter: 0 });
              return;
            }
            const standing = earlierOf(readsOfState(store.state()), key);
            if (standing?.before !== beforeOrdinal) {
              signal(scope, { kind: "baseline-committed" });
              return;
            }
            // Where this page left off, and whether the Mate has more before it.
            const before = Math.min(beforeOrdinal, ...page.runs.map((run) => run.ordinal));
            const held = readsOfState(store.state()).fact("mateEngineGauge", id);
            const gauge: FamilyValues["mateEngineGauge"] =
              held.kind === "known"
                ? held.value
                : { environmentId: key.environmentId, usage: null, progress: {} };
            Atom.batch(() => {
              deliverPage(key, [
                ...rowsOf(
                  key,
                  cursor.epoch,
                  {
                    runs: page.runs,
                    items: lacked.items,
                    requests: [...page.requests, ...lacked.requests],
                    head: cursor.seq,
                  },
                  undefined,
                ),
                ...lacked.spans.map((span) => spanRow(key, span)),
                {
                  family: "mateEngineGauge",
                  id,
                  value: { ...gauge, earlier: { before, more: page.more } },
                  revision: { kind: "mate-link", sequence: ++heard },
                },
              ]);
              signal(scope, { kind: "baseline-committed" });
            });
          },
        }),
      ),
    );
    reading(key, fiber);
    return true;
  };

  /**
   * Reads the next page of a run not held whole, the way its card's scroll goes: `later` after
   * the stretch it holds, `earlier` before it — from its end for a run whose start alone is held
   * (read from its start, or not at all), as a live card's scroll reaches the run before its live
   * one; it is held from its end on. Its span says while it reads; a read that fails leaves what it
   * holds, and the next ask reads again. Nothing when the run is whole that way, a page is already
   * being read, or the conversation has not opened.
   */
  const readRunPage = (
    key: EngineConversationKey,
    runId: string,
    direction: "earlier" | "later",
  ): boolean => {
    if (closed || withheld.has(key.environmentId)) return false;
    const cursor = cursors.get(engineConversationId(key));
    if (cursor === undefined) return false;
    const spanNow = () => {
      const held = readsOfState(store.state()).fact(
        "mateEngineSpan",
        engineFactId(key.environmentId, runId),
      );
      if (held.kind !== "known") return null;
      const { environmentId: _environmentId, failed: _failed, ...span } = held.value;
      return span;
    };
    const span = spanNow();
    if (span === null) return false;
    const fromItsEnd = direction === "earlier" && span.from === null && span.to !== null;
    const at: RunPageAt | null =
      direction === "later"
        ? span.to === null
          ? null
          : { after: span.to }
        : span.from !== null
          ? { before: span.from }
          : fromItsEnd
            ? {}
            : null;
    if (span.reading !== null || at === null) return false;
    /** The span as it stands, while it still ends where this page begins. */
    const standing = () => {
      const now = spanNow();
      if (now === null) return null;
      const there =
        direction === "later"
          ? now.to === span.to
          : now.from === span.from && (!fromItsEnd || now.to === span.to);
      return there ? { ...now, reading: now.reading === direction ? null : now.reading } : null;
    };
    const failed = () => {
      const now = closed ? null : standing();
      if (now !== null) deliverPage(key, [spanRow(key, { ...now, failed: true })]);
    };
    deliverPage(key, [spanRow(key, { ...span, reading: direction })]);
    const fiber = Effect.runFork(
      wire.readRun(key, runId, at).pipe(
        Effect.flatMap((page) =>
          page._tag === "Page"
            ? Effect.map(wholeResults(key, page.items), (items) => ({ ...page, items }))
            : Effect.fail(unservedFault(page.unserved)),
        ),
        Effect.match({
          onFailure: failed,
          onSuccess: (page) => {
            if (closed) return;
            // Unverified while the page was read: nothing of it is kept, and it can be asked again.
            if (withheld.has(key.environmentId)) return failed();
            const now = standing();
            if (now === null) return;
            const seqs = page.items.map((item) => item.seq);
            const more = page.more && seqs.length > 0;
            const moved =
              direction === "later"
                ? { ...now, to: more ? Math.max(...seqs) : null }
                : {
                    ...now,
                    from: more ? Math.min(...seqs) : null,
                    ...(fromItsEnd ? { to: null } : {}),
                  };
            Atom.batch(() =>
              deliverPage(key, [
                ...rowsOf(
                  key,
                  cursor.epoch,
                  {
                    runs: page.runs,
                    items: page.items,
                    requests: page.requests,
                    head: cursor.seq,
                  },
                  undefined,
                ),
                spanRow(key, moved),
              ]),
            );
          },
        }),
      ),
    );
    reading(key, fiber);
    return true;
  };

  return {
    readEarlier,
    readRunPage,
    /**
     * HQ says the person may no longer open this Mate: its words leave memory at once, a kept
     * conversation's too, which has no link of its own to hear it from.
     */
    denied: (environmentId: string, message: string) =>
      receiveAccess(environmentId, { outcome: "authoritative-denial", message }),
    /** Holds the conversation while drawn; the returned release lets it go. */
    hold(key: EngineConversationKey): () => void {
      if (closed) return () => {};
      const byEnvironment = known.get(key.environmentId) ?? new Map();
      byEnvironment.set(engineConversationId(key), key);
      known.set(key.environmentId, byEnvironment);
      watchAccess(key.environmentId);
      const link = engineConversationLink(key);
      const fault = streamOf(store.state(), link).fault;
      const refusedForAccess =
        !withheld.has(key.environmentId) &&
        !links.held(link) &&
        (fault?.outcome === "access-unverified" || fault?.outcome === "authoritative-denial");
      const release = links.hold(
        link,
        Object.values(engineConversationScopes(key)),
        () => attempt(key) as Effect.Effect<never, StreamFault>,
        {
          graceMs: options.forgetAfterMs ?? ENGINE_FORGET_AFTER_MS,
          expire: () => {
            known.get(key.environmentId)?.delete(engineConversationId(key));
            forget(key);
          },
        },
      );
      // Refused for its Mate's access, held again after that access came back: it tries anew.
      if (refusedForAccess) links.held(link)?.recover();
      return release;
    },
    retry(key: EngineConversationKey) {
      links.held(engineConversationLink(key))?.retry();
    },
    /** Holds a Mate's conversation rows (its menu) while drawn. */
    holdRows(environmentId: string): () => void {
      if (closed) return () => {};
      watchAccess(environmentId);
      const link = engineRowsLink(environmentId);
      const scope = engineRowsScope(environmentId);
      return links.hold(
        link,
        [scope],
        () =>
          Effect.gen(function* () {
            const access = withheld.get(environmentId);
            if (access !== undefined) return yield* Effect.fail(access);
            signal(link, { kind: "handshake" });
            signal(scope, { kind: "attempt" });
            signal(scope, { kind: "handshake" });
            const generation = streamOf(store.state(), scope).generation;
            yield* Stream.runForEach(wire.subscribeRows(environmentId), (frame) =>
              Effect.suspend(() => {
                if (closed) return Effect.void;
                const deliver = (rows: EngineRowsFrame & { type: "snapshot" | "row" }) => {
                  const list = rows.type === "snapshot" ? rows.rows : [rows.row];
                  store.dispatch({
                    kind: "delivery",
                    via: "mate-direct",
                    scopes: [{ scope, generation }],
                    reset: rows.type === "snapshot",
                    rows: list.map((row): Row => ({
                      family: "mateEngineRow",
                      id: engineFactId(environmentId, row.conversationId),
                      value: { ...row, environmentId },
                      revision: { kind: "mate-conversation", ...row.revision },
                    })),
                    removals: [],
                  });
                };
                switch (frame.type) {
                  case "snapshot":
                  case "row":
                    deliver(frame);
                    return Effect.void;
                  case "synchronized":
                    signal(scope, { kind: "baseline-committed" });
                    signal(link, { kind: "baseline-committed" });
                    return Effect.void;
                  case "unserved":
                    return Effect.fail(unservedFault(frame));
                  default:
                    return Effect.void;
                }
              }),
            );
            return yield* Effect.fail<StreamFault>({
              outcome: "transient",
              message: "The conversation rows' subscription ended.",
            });
          }),
        null,
      );
    },
    /** Where a conversation's subscription stands: for its operations and tests. */
    cursor: (key: EngineConversationKey) => cursors.get(engineConversationId(key)) ?? null,
    close() {
      closed = true;
      links.close();
      endReads(null);
      for (const fiber of watches.values()) void Effect.runFork(Fiber.interrupt(fiber));
      watches.clear();
      cursors.clear();
      known.clear();
    },
  };
}
