/**
 * Conversations: the actor registry, keyed by owner. An `RcMap` keyed by owner id makes an actor
 * on first use — with the domain of the owner kind that owns the id (a conversation's, or one the
 * wiring registered in `OwnerDomains`, such as the crew's) — and releases it after an idle
 * time-to-live; the next use rehydrates it from the store (snapshot plus tail fold). Every
 * producer holds the actor while its command is in flight, so an actor is only evicted with an
 * empty mailbox. Each owner has one actor, so one writer, whatever its kind.
 *
 * `ask`, `state` and `subscribe` are the conversation's, and refuse another kind's id; `tell` takes
 * the engine's own inputs (an effect settled, a wake fired, a restart) to any owner, whatever its
 * kind; `owner(domain)` gives a kind its typed door.
 *
 * @module engine/Conversations
 */
import type { SqlError } from "effect/sql/SqlError";
import * as Context from "effect/Context";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as RcMap from "effect/RcMap";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import {
  type CommandResult,
  ConversationId,
  type EngineEvent,
  type KnownEngineEvent,
  type OwnerKind,
  type Rejection,
} from "@t3tools/contracts";
import { WORK_ALIVE } from "@t3tools/contracts";

import {
  CommandRejected,
  makeOwnerActor,
  type Accepted,
  type OwnerActor,
  type StepFailure,
} from "./ConversationActor.ts";
import { MateServing, TurnsAsked } from "./ports.ts";
import type { Envelope } from "./domain/command.ts";
import { RECOVERED_COMMAND_PREFIX } from "./domain/ids.ts";
import { conversationDomain } from "./conversationDomain.ts";
import { activeRun, closedByKey, runOfTurn, type ConversationState } from "./domain/state.ts";
import {
  makeUpdateAdmission,
  makeUpdateHold,
  updateRefusal,
  type UpdateAdmission,
  type UpdateHold,
} from "./updateAdmission.ts";
import { EngineSignals } from "./EngineSignals.ts";
import { watchCommit } from "./watch.ts";
import {
  ENGINE_INPUTS,
  OwnerDomains,
  type AnyDomain,
  type Domain,
  type OwnerEnvelope,
  type OwnerEvent,
} from "./owners.ts";
import { receiptsOf } from "./store/receipts.ts";
import {
  foldsToRun,
  EngineStore,
  EngineStoreError,
  type OwnerFold,
  type OwnerStore,
} from "./store/EngineStore.ts";

/** One owner kind's typed door into the registry. */
export interface OwnerHandle<S, C, E> {
  readonly ask: (
    envelope: OwnerEnvelope<C>,
  ) => Effect.Effect<Accepted, CommandRejected | StepFailure | EngineStoreError>;
  readonly tell: (
    envelope: OwnerEnvelope<C>,
  ) => Effect.Effect<CommandResult, StepFailure | EngineStoreError>;
  readonly state: (owner: ConversationId) => Effect.Effect<S, EngineStoreError>;
  /** What a command heard, or null for one that never arrived; other words are refused. */
  readonly receipt: (
    envelope: Pick<OwnerEnvelope<C>, "conversationId" | "commandId" | "requestKey">,
  ) => Effect.Effect<CommandResult | null, EngineStoreError>;
  /** The durable events after a cursor, then each new one as it commits. */
  readonly subscribe: (
    owner: ConversationId,
    afterSeq: number,
  ) => Stream.Stream<E, EngineStoreError>;
}

export interface ConversationsShape {
  readonly reader: Effect.Effect<SqlClient.SqlClient, SqlError>;
  readonly afterCommit: (owner: ConversationId) => Effect.Effect<void, EngineStoreError>;
  readonly updateAdmission?: UpdateAdmission;
  readonly updateHold?: UpdateHold;
  readonly inventoryChanges: Stream.Stream<"writers" | "settled">;
  /**
   * Whether a run or a crew's work works may have moved (`readMateTurn`): a run started, waited on
   * its person, resumed or settled, or a crew commit asked for work or recorded its outcome.
   */
  readonly turnChanges: Stream.Stream<void>;
  readonly originOpened: Stream.Stream<void>;
  /** The conversation whose run ended, each time one does. */
  readonly runEnds: Stream.Stream<ConversationId>;
  /** People and the wire: the accepted result, or why it was refused. */
  readonly ask: (
    envelope: Envelope,
  ) => Effect.Effect<Accepted, CommandRejected | StepFailure | EngineStoreError>;
  /**
   * The pump, the worker, the scheduler and boot: returns once the step is committed. The engine's
   * own inputs reach any owner; another command, a conversation only.
   */
  readonly tell: (
    envelope: Envelope,
  ) => Effect.Effect<CommandResult, StepFailure | EngineStoreError>;
  /** The conversation's state as its actor holds it: what a view reads besides the record. */
  readonly state: (
    conversation: ConversationId,
  ) => Effect.Effect<ConversationState, EngineStoreError>;
  /** The durable events after a cursor, then each new one as it commits. */
  readonly subscribe: (
    conversation: ConversationId,
    afterSeq: number,
  ) => Stream.Stream<EngineEvent, EngineStoreError>;
  /**
   * Reads an owner's record as an actor's first use would (a snapshot of another state shape or
   * epoch is rewritten) and keeps nothing. An owner no registered kind takes is not read.
   */
  readonly read: (owner: ConversationId) => Effect.Effect<void, EngineStoreError>;
  /**
   * The owners whose `read` writes, each with the seq its fold starts from and its head: its fold crosses the snapshot cadence (`foldsToRun`),
   * as one with no snapshot of this build's key, or one a staged build folded, does. Reading any other owner writes
   * nothing, so the boot leaves it to its first use.
   */
  readonly refolds: Effect.Effect<ReadonlyArray<OwnerFold>, EngineStoreError>;
  readonly processPrefixes: readonly string[];
  /** The kind that owns an id; none when no registered kind does. */
  readonly kindOf: (owner: ConversationId) => OwnerKind | undefined;
  /** A registered kind's typed door: its own commands, state and events. */
  readonly owner: <
    S extends { readonly headSeq: number },
    C extends { readonly _tag: string },
    E extends OwnerEvent,
    D,
  >(
    domain: Domain<S, C, E, D>,
  ) => OwnerHandle<S, C, E>;
}

export class Conversations extends Context.Service<Conversations, ConversationsShape>()(
  "t3/engine/Conversations",
) {}

export interface ConversationsOptions {
  readonly idleTimeToLive?: Duration.Input;
  readonly mailboxCapacity?: number;
}

const DEFAULT_IDLE_TIME_TO_LIVE = "5 minutes";
const BACKLOG_PAGE = 1000;

type AnyActor = OwnerActor<any, any, any>;

const makeConversations = Effect.fn("makeConversations")(function* (
  options: ConversationsOptions = {},
) {
  const store = yield* EngineStore;
  const sql = yield* SqlClient.SqlClient;
  const receipts = receiptsOf(sql);
  const signals = yield* EngineSignals;
  const scope = yield* Effect.scope;
  const reader = yield* Effect.cachedWithTTL(
    Effect.gen(function* () {
      const [database] = yield* sql<{ file: string }>`PRAGMA database_list`;
      if (!database?.file) return sql;
      const sqlite = yield* Effect.promise(() => import("../persistence/NodeSqliteClient.ts"));
      const services = yield* Layer.buildWithScope(
        sqlite.layer({ filename: database.file, readonly: true }),
        scope,
      );
      return Context.get(services, SqlClient.SqlClient);
    }),
    (exit) => (exit._tag === "Success" ? "Infinity" : 0),
  );
  const registered = Option.getOrElse(yield* Effect.serviceOption(OwnerDomains), () => []);

  /** The kind that owns an id: a registered one first; the conversation takes the rest. */
  const domainOf = (owner: ConversationId): AnyDomain | undefined =>
    registered.find((domain) => domain.owns(owner)) ??
    (conversationDomain.owns(owner) ? (conversationDomain as AnyDomain) : undefined);

  // The conversation's record is the store's own `load` and `commit` (a test may wrap them).
  const conversationStore = {
    load: store.load,
    commit: store.commit,
    events: store.events,
  } as unknown as OwnerStore<any, any, any, any>;
  const storeOf = (domain: AnyDomain) =>
    domain === conversationDomain ? conversationStore : store.owner(domain);

  const updateAdmission = yield* makeUpdateAdmission;
  const updateHold = yield* makeUpdateHold;
  const inventoryChanges = yield* PubSub.unbounded<"writers" | "settled">();
  const runEnds = yield* PubSub.unbounded<ConversationId>();
  const originOpened = yield* PubSub.sliding<void>(1);
  const turnChanges = yield* PubSub.unbounded<void>();
  /** Whether a run or a crew's work works may have moved: the turn reads again. */
  const turnMoved = Effect.asVoid(PubSub.publish(turnChanges, undefined));
  const turns = yield* Effect.serviceOption(TurnsAsked);
  const serving = yield* Effect.serviceOption(MateServing);
  const withHelpers: typeof conversationDomain = {
    ...conversationDomain,
    decide: (state, envelope, now) => {
      const input: Envelope =
        envelope.command._tag === "Stop" &&
        Option.isSome(turns) &&
        turns.value.hasWokenHelper(envelope.conversationId)
          ? { ...envelope, wokenHelper: true }
          : envelope;
      return conversationDomain.decide(state, input, now);
    },
  };
  const watchConversation = (
    owner: ConversationId,
    events: ReadonlyArray<KnownEngineEvent>,
    state: ConversationState,
    command: Envelope["command"],
    now: number,
  ) =>
    Effect.gen(function* () {
      if (Option.isSome(turns)) {
        const openings = [];
        // A filed turn may end without ending the run that holds its items.
        const filedEnds = [];
        const helpers: Array<Parameters<TurnsAsked["Service"]["changed"]>[3]["helpers"][number]> =
          [];
        let sessionClosed = false;
        if (command._tag === "ProviderSignals" && command.sessionId === state.session?.id) {
          // The state is after the batch. A helper can wake just before its turn ends in that batch.
          let active = state.activeRunId;
          for (let i = command.signals.length - 1; i >= 0; i--) {
            const signal = command.signals[i]!;
            if (signal.kind === "work-upserted" && signal.workKind === "helper") {
              const open = Object.values(state.items).find((item) => item.key === signal.work);
              helpers.push({
                work: signal.work,
                alive: WORK_ALIVE.has(signal.status),
                active,
                run: open?.runId ?? closedByKey(state, signal.work)?.runId ?? null,
                woken: open === undefined,
                ...(signal.helper === undefined ? {} : { by: signal.helper }),
              });
            } else if (signal.kind === "work-handed") {
              const run = signal.turn === undefined ? undefined : runOfTurn(state, signal.turn);
              helpers.push({
                active: run?.id ?? null,
                restricted:
                  run?.filed?.some((f) => f.turn === signal.turn && f.restricted) === true,
                ...(signal.helper === undefined ? {} : { by: signal.helper }),
              });
            } else if (signal.kind === "turn-ended") {
              const run = runOfTurn(state, signal.turn);
              if (run?.filed?.some((f) => f.turn === signal.turn)) filedEnds.push(run.id);
              else active = run?.id ?? null;
            } else if (signal.kind === "turn-started") {
              active = null;
            }
          }
          helpers.reverse();
        }
        let changed = false;
        for (const event of events) {
          if (event._tag === "RunStarted" || event._tag === "TurnFiled") {
            const signal =
              command._tag === "ProviderSignals"
                ? command.signals.find((s) => s.kind === "turn-started" && s.turn === event.turn)
                : undefined;
            openings.push({
              run: event.runId,
              from: signal?.kind === "turn-started" ? (signal.openedAt ?? event.at) : event.at,
              filed: event._tag === "TurnFiled",
              restricted:
                event._tag === "TurnFiled" &&
                state.runs[event.runId]?.filed?.some(
                  (filed) => filed.turn === event.turn && filed.restricted,
                ) === true,
            });
          } else if (event._tag === "SessionClosed") {
            sessionClosed = true;
          } else if (
            event._tag === "RunEnded" ||
            event._tag === "RunRequeued" ||
            event._tag === "RequestAnswered" ||
            (event._tag === "ItemOpened" &&
              event.body.kind === "person" &&
              event.body.delivery.state === "steered")
          )
            changed = true;
        }
        if (changed || openings.length || filedEnds.length || helpers.length || sessionClosed) {
          const active = activeRun(state);
          const starting = openings.some(({ run, filed }) => !filed && run === active?.id);
          yield* turns.value.changed(
            owner,
            state,
            now,
            { openings, filedEnds, helpers, sessionClosed },
            (askedBy) =>
              Option.isSome(serving)
                ? serving.value.retain(owner, state.threadGeneration, askedBy, starting)
                : Effect.void,
          );
        }
      }
      yield* watchCommit(sql, owner, events);
      for (const event of events) {
        if (event._tag === "RunEnded") yield* PubSub.publish(runEnds, owner);
        if (
          event._tag === "RequestOpened" &&
          (event.ask.kind === "origin" ||
            event.ask.kind === "mirror" ||
            event.ask.kind === "github-send")
        )
          yield* PubSub.publish(originOpened, undefined);
        if (
          event._tag === "RunEnded" ||
          (event._tag === "ItemClosed" &&
            event.body.kind === "work" &&
            event.body.workKind === "helper")
        ) {
          yield* PubSub.publish(inventoryChanges, "settled");
          yield* turnMoved;
        } else if (
          event._tag === "RunAdmitted" ||
          event._tag === "RunStarted" ||
          event._tag === "RunRequeued" ||
          event._tag === "LeaseBound" ||
          event._tag === "LeaseUnbound" ||
          (event._tag === "ItemOpened" &&
            event.body.kind === "work" &&
            event.body.workKind === "helper" &&
            WORK_ALIVE.has(event.body.status))
        ) {
          yield* PubSub.publish(inventoryChanges, "writers");
          yield* turnMoved;
        } else if (event._tag === "RunWaiting" || event._tag === "RunResumed") {
          // Whether a run works moved, its writers did not.
          yield* turnMoved;
        }
      }
    });
  const actors = yield* RcMap.make({
    lookup: (owner: ConversationId) =>
      Effect.gen(function* () {
        const domain = domainOf(owner);
        if (domain === undefined) {
          return yield* new EngineStoreError({
            operation: "actor",
            cause: new Error(`no owner kind takes ${owner}`),
          });
        }
        return (yield* makeOwnerActor(
          domain === conversationDomain ? withHelpers : domain,
          owner,
          storeOf(domain),
          signals,
          options.mailboxCapacity === undefined ? {} : { mailboxCapacity: options.mailboxCapacity },
          domain === conversationDomain
            ? (events, _outbox, state, command, now) =>
                watchConversation(
                  owner,
                  events as ReadonlyArray<KnownEngineEvent>,
                  state,
                  command,
                  now,
                )
            : domain.kind === "crew"
              ? (_events, outboxChanged) => (outboxChanged ? turnMoved : Effect.void)
              : undefined,
        )) as AnyActor;
      }),
    idleTimeToLive: options.idleTimeToLive ?? DEFAULT_IDLE_TIME_TO_LIVE,
  });

  /** The owner's actor; a build that failed is forgotten, so the next use builds again. */
  const actor = (owner: ConversationId) =>
    RcMap.get(actors, owner).pipe(Effect.tapError(() => RcMap.invalidate(actors, owner)));

  const withActor = <A, E>(owner: ConversationId, use: (actor: AnyActor) => Effect.Effect<A, E>) =>
    Effect.scoped(Effect.flatMap(actor(owner), use));

  const backlog = Effect.fnUntraced(function* (
    events: (
      owner: ConversationId,
      afterSeq: number,
      limit?: number,
    ) => Effect.Effect<ReadonlyArray<OwnerEvent>, EngineStoreError>,
    owner: ConversationId,
    afterSeq: number,
  ) {
    const read: Array<OwnerEvent> = [];
    for (;;) {
      const page = yield* events(owner, read.at(-1)?.seq ?? afterSeq, BACKLOG_PAGE);
      read.push(...page);
      if (page.length < BACKLOG_PAGE) return read;
    }
  });

  const subscribeWith = (domain: AnyDomain, owner: ConversationId, afterSeq: number) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const held = yield* actor(owner);
        // Subscribe before reading the backlog, so nothing committed in between is missed.
        const live = yield* held.subscribe;
        const past = yield* backlog(storeOf(domain).events, owner, afterSeq);
        const cursor = past.at(-1)?.seq ?? afterSeq;
        return Stream.concat(
          Stream.fromIterable(past),
          Stream.fromSubscription(live).pipe(
            Stream.filter((event: OwnerEvent) => event.seq > cursor),
          ),
        );
      }),
    );

  /** A door for one kind: an id another kind owns is refused, never handed to the wrong rules. */
  const handleFor = <S, C, E>(domain: AnyDomain): OwnerHandle<S, C, E> => {
    const mine = (owner: ConversationId) => domainOf(owner) === domain;
    const refusal = (owner: ConversationId): Rejection => ({
      reason: "not-a-conversation",
      detail: `${owner} is not a ${domain.kind}'s.`,
    });
    const wrongOwner = (owner: ConversationId) =>
      new EngineStoreError({
        operation: "owner",
        cause: new Error(`${owner} is not a ${domain.kind}'s`),
      });
    return {
      ask: (envelope) =>
        mine(envelope.conversationId)
          ? withActor(envelope.conversationId, (held) => held.ask(envelope))
          : Effect.fail(new CommandRejected({ rejection: refusal(envelope.conversationId) })),
      tell: (envelope) =>
        mine(envelope.conversationId)
          ? withActor(envelope.conversationId, (held) => held.tell(envelope))
          : Effect.succeed<CommandResult>({
              _tag: "Rejected",
              rejection: refusal(envelope.conversationId),
            }),
      state: (owner) =>
        mine(owner)
          ? withActor(owner, (held) => held.state as Effect.Effect<S>)
          : Effect.fail(wrongOwner(owner)),
      receipt: (envelope) =>
        mine(envelope.conversationId)
          ? receipts
              .read(envelope, envelope.requestKey)
              .pipe(
                Effect.mapError((cause) => new EngineStoreError({ operation: "receipt", cause })),
              )
          : Effect.fail(wrongOwner(envelope.conversationId)),
      subscribe: (owner, afterSeq) =>
        mine(owner)
          ? (subscribeWith(domain, owner, afterSeq) as Stream.Stream<E, EngineStoreError>)
          : Stream.fail(wrongOwner(owner)),
    };
  };

  const conversations = handleFor<ConversationState, Envelope["command"], EngineEvent>(
    conversationDomain as AnyDomain,
  );

  const engineInputs = new Set<string>(ENGINE_INPUTS);

  return Conversations.of({
    updateAdmission,
    updateHold,
    inventoryChanges: Stream.fromPubSub(inventoryChanges),
    turnChanges: Stream.fromPubSub(turnChanges),
    originOpened: Stream.fromPubSub(originOpened),
    runEnds: Stream.fromPubSub(runEnds),
    ask: (envelope) =>
      updateAdmission.run(envelope.command._tag, conversations.ask(envelope)).pipe(
        Effect.flatMap((accepted) =>
          accepted === undefined
            ? Effect.fail(
                new CommandRejected({
                  rejection: { reason: "unknown", detail: updateRefusal(envelope.command._tag) },
                }),
              )
            : Effect.succeed(accepted),
        ),
      ),
    tell: (envelope) =>
      updateAdmission
        .run(
          envelope.command._tag,
          engineInputs.has(envelope.command._tag) && domainOf(envelope.conversationId) !== undefined
            ? withActor(envelope.conversationId, (held) => held.tell(envelope))
            : conversations.tell(envelope),
        )
        .pipe(
          Effect.map(
            (result): CommandResult =>
              result ?? {
                _tag: "Rejected",
                rejection: { reason: "unknown", detail: updateRefusal(envelope.command._tag) },
              },
          ),
        ),
    reader,
    afterCommit: (owner) => withActor(owner, (held) => held.afterCommit),
    state: conversations.state,
    subscribe: conversations.subscribe,
    read: (owner) => {
      const domain = domainOf(owner);
      return domain === undefined ? Effect.void : Effect.asVoid(storeOf(domain).load(owner));
    },
    refolds: foldsToRun(domainOf).pipe(
      Effect.provideService(SqlClient.SqlClient, sql),
      Effect.mapError((cause) => new EngineStoreError({ operation: "refolds", cause })),
    ),
    processPrefixes: [
      RECOVERED_COMMAND_PREFIX,
      ...[conversationDomain, ...registered].flatMap((domain) => domain.processCommandPrefixes),
    ],
    kindOf: (owner) => domainOf(owner)?.kind,
    owner: (domain) => handleFor(domain as AnyDomain),
  });
});

export const layer = (options: ConversationsOptions = {}) =>
  Layer.effect(Conversations, makeConversations(options));
