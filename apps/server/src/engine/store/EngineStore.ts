/**
 * EngineStore: every owner's durable record — a conversation's, and the crew's.
 *
 * `commit` is ONE transaction: reserve the receipt (a duplicate command returns the stored result
 * and writes nothing), append the events with a gapless per-owner `seq`, update the projections
 * (the owner kind's own, plus the outbox's settled rows and the wakes every kind shares), insert
 * outbox rows `ON CONFLICT DO NOTHING`, settle the receipt, and snapshot the state every K events.
 * Every event is encoded by its kind's codec before it is written, and a step one of whose events
 * does not encode is refused (`invalid-signal`): the store never writes what it could not read
 * back. The kind can reserve a claim shared by its owners inside the same transaction. A rejected
 * command writes its receipt so a retry returns the same answer. `load` is the latest snapshot
 * plus a fold of the events after it; a fold past the cadence
 * (a snapshot of another state shape or epoch, or none) writes its snapshot as it goes. A snapshot
 * is keyed by its kind's state shape, which the build hashes, and its epoch (`snapshotKey`).
 *
 * `load`, `commit` and `events` are the conversation's; `owner(domain)` gives any kind the same.
 *
 * @module engine/store/EngineStore
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import {
  CommandResult,
  ENGINE_EVENT_VERSION,
  ConversationId,
  type EffectOutcome,
  type EngineEvent,
  type KnownEngineEvent,
  type OwnerKind,
} from "@t3tools/contracts";

import type { Command, EventDraft } from "../domain/command.ts";
import { conversationDomain } from "../conversationDomain.ts";
import { readTaskTake, readUnbegunTakes } from "./takenTaskHolds.ts";
import { receiptsOf } from "./receipts.ts";
import { builtShape } from "./builtShapes.ts";
import { dropSentRunOfItem } from "./runSent.ts";
import type { ConversationState } from "../domain/state.ts";
import type { Domain, OwnerDecision, OwnerEnvelope, OwnerEvent } from "../owners.ts";
import { ServerCommandReadiness } from "../../spi/serverCommandReadiness.ts";

/** The key of the snapshots an owner kind reads and writes: its state's shape and its epoch. */
export const snapshotKey = (domain: {
  readonly kind: OwnerKind;
  readonly stateEpoch: string;
}): string => `${builtShape(domain.kind)}/${domain.stateEpoch}`;

/** The record could not be read or written, or held a row this build cannot decode. */
export class EngineStoreError extends Schema.TaggedError<EngineStoreError>()("EngineStoreError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return `engine store ${this.operation} failed: ${String(this.cause)}`;
  }
}

export const isEngineStoreError = Schema.is(EngineStoreError);

export interface OwnerCommitInput<S, C, D> {
  readonly envelope: OwnerEnvelope<C>;
  readonly decision: OwnerDecision<D>;
  /** The actor's state before the step: its head must be the stored head. */
  readonly state: S;
  readonly now: number;
}

export interface OwnerCommitted<S, E> {
  readonly result: CommandResult;
  /** The events written, stamped; empty for a duplicate or a rejection. */
  readonly events: ReadonlyArray<E>;
  /** The state after the step. */
  readonly state: S;
  readonly duplicate: boolean;
  /**
   * The step queued outbox rows or recorded an effect's outcome (its row closed, so its lane's
   * next row may run): the worker looks again.
   */
  readonly outboxChanged: boolean;
  /** The step armed, fired or cancelled a wake: the scheduler re-reads. */
  readonly wakesChanged: boolean;
}

/** One owner kind's record. */
export interface OwnerStore<S, C, E, D> {
  readonly load: (owner: ConversationId) => Effect.Effect<S, EngineStoreError>;
  readonly commit: (
    input: OwnerCommitInput<S, C, D>,
  ) => Effect.Effect<OwnerCommitted<S, E>, EngineStoreError>;
  readonly events: (
    owner: ConversationId,
    afterSeq: number,
    limit?: number,
  ) => Effect.Effect<ReadonlyArray<E>, EngineStoreError>;
}

type CommitInput = OwnerCommitInput<ConversationState, Command, EventDraft>;

export interface Committed extends Omit<
  OwnerCommitted<ConversationState, KnownEngineEvent>,
  "events"
> {
  /** The events written, stamped; empty for a duplicate or a rejection. */
  readonly events: ReadonlyArray<KnownEngineEvent>;
}

export interface EngineStoreShape {
  readonly load: (
    conversation: ConversationId,
  ) => Effect.Effect<ConversationState, EngineStoreError>;
  readonly commit: (input: CommitInput) => Effect.Effect<Committed, EngineStoreError>;
  readonly taskTake: (
    taskId: string,
    conversationId?: ConversationId,
  ) => Effect.Effect<Effect.Success<ReturnType<typeof readTaskTake>>, EngineStoreError>;
  readonly unbegunTakes: Effect.Effect<ReadonlyArray<string>, EngineStoreError>;
  readonly events: (
    conversation: ConversationId,
    afterSeq: number,
    limit?: number,
  ) => Effect.Effect<ReadonlyArray<EngineEvent>, EngineStoreError>;
  /** Any owner kind's record, by its domain. */
  readonly owner: <
    S extends { readonly headSeq: number },
    C extends { readonly _tag: string },
    E extends OwnerEvent,
    D,
  >(
    domain: Domain<S, C, E, D>,
  ) => OwnerStore<S, C, E, D>;
}

export class EngineStore extends Context.Service<EngineStore, EngineStoreShape>()(
  "t3/engine/store/EngineStore",
) {}

/** Snapshot the state every K events. */
const SNAPSHOT_EVERY = 100;

/**
 * Whether a fold from `fromSeq` to `headSeq` writes a snapshot: it crosses the cadence. A commit
 * folds from its head; a load from its snapshot when that is of this state version, else from 0.
 */
export const crossesSnapshot = (fromSeq: number, headSeq: number): boolean =>
  Math.floor(headSeq / SNAPSHOT_EVERY) > Math.floor(fromSeq / SNAPSHOT_EVERY);
const DEFAULT_EVENTS_PAGE = 1000;

/**
 * Deletes every snapshot of a key other than these domains' own, for the owners of their kinds: the
 * boot's, once it has read its own. Another kind's owners are left alone.
 */
export const dropOtherSnapshots = Effect.fn("dropOtherSnapshots")(function* (
  domains: ReadonlyArray<Parameters<typeof snapshotKey>[0]>,
) {
  const sql = yield* SqlClient.SqlClient;
  for (const domain of domains) {
    yield* sql`
      DELETE FROM engine_snapshot WHERE key != ${snapshotKey(domain)} AND owner_id IN (
        SELECT conversation_id FROM engine_conversation WHERE owner_kind = ${domain.kind}
      )
    `;
  }
});

/** An owner whose load writes: it folds from its own key's snapshot (seq 0 with none) to its head. */
export interface OwnerFold {
  readonly owner: ConversationId;
  readonly from: number;
  readonly head: number;
}
/**
 * The owners whose load writes: its fold from its own key's snapshot (or from nothing) crosses the
 * cadence. Owners no domain takes are left out.
 */
export const foldsToRun = Effect.fn("foldsToRun")(function* (
  domainOf: (owner: ConversationId) => Parameters<typeof snapshotKey>[0] | undefined,
) {
  const sql = yield* SqlClient.SqlClient;
  const [rows, snapshots] = yield* Effect.all([
    sql<{ readonly conversation_id: string; readonly head_seq: number }>`
      SELECT conversation_id, head_seq FROM engine_conversation ORDER BY conversation_id
    `,
    sql<{ readonly owner_id: string; readonly key: string; readonly seq: number }>`
      SELECT owner_id, key, seq FROM engine_snapshot
    `,
  ]);
  const seqs = new Map(snapshots.map((row) => [`${row.owner_id}\n${row.key}`, row.seq]));
  return rows.flatMap((row): Array<OwnerFold> => {
    const owner = ConversationId.make(row.conversation_id);
    const domain = domainOf(owner);
    if (domain === undefined) return [];
    const from = seqs.get(`${owner}\n${snapshotKey(domain)}`) ?? 0;
    return crossesSnapshot(from, row.head_seq) ? [{ owner, from, head: row.head_seq }] : [];
  });
});
/** The owners of {@link foldsToRun}. */
export const ownersToFold = (
  domainOf: (owner: ConversationId) => Parameters<typeof snapshotKey>[0] | undefined,
) => Effect.map(foldsToRun(domainOf), (folds) => folds.map((fold) => fold.owner));
/**
 * A load that folds a long history writes its snapshot every this many events, and once more at
 * the head. Each write stringifies the whole state, so commit's cadence would write a large
 * state once per page; this keeps what a cut-short load folded at a tenth of the writes.
 */
export const REFOLD_SNAPSHOT_EVERY = 10_000;

interface EventRow {
  readonly conversation_id: string;
  readonly seq: number;
  readonly type: string;
  readonly v: number;
  readonly at: number;
  readonly command_id: string;
  readonly payload_json: string;
}

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

const decodeRowFields = (row: EventRow) =>
  Effect.map(decodeJson(row.payload_json), (payload): Readonly<Record<string, unknown>> => ({
    ...(payload as object),
    _tag: row.type,
    v: row.v,
    conversationId: row.conversation_id,
    seq: row.seq,
    at: row.at,
    commandId: row.command_id,
  }));

const HEADER_KEYS = new Set(["_tag", "v", "conversationId", "seq", "at", "commandId"]);

/** The event's own fields: the header lives in the row's columns. */
const payloadOf = (event: OwnerEvent): string =>
  JSON.stringify(
    Object.fromEntries(Object.entries(event).filter(([key]) => !HEADER_KEYS.has(key))),
  );

/** Stamps drafts with the header the store writes: gapless seq after the head, one time. */
const stamp = <D, E>(
  head: number,
  envelope: OwnerEnvelope<unknown>,
  drafts: ReadonlyArray<D>,
  at: number,
): ReadonlyArray<E> =>
  drafts.map(
    (draft, index) =>
      ({
        ...draft,
        v: ENGINE_EVENT_VERSION,
        conversationId: envelope.conversationId,
        seq: head + index + 1,
        at,
        commandId: envelope.commandId,
      }) as E,
  );

const json = (value: unknown): string | null =>
  value === null || value === undefined ? null : JSON.stringify(value);
const jsonText = (value: unknown): string => JSON.stringify(value);

const effectState = {
  ok: "done",
  failed: "failed",
  cut: "cut",
  "timed-out": "failed",
  unknown: "failed",
} as const;

type Shared<Tag extends string> = Extract<KnownEngineEvent, { readonly _tag: Tag }>;

/** The projections every owner kind shares: an effect's outcome, and its wakes. */
const projectShared = (sql: SqlClient.SqlClient, event: OwnerEvent) => {
  switch (event._tag) {
    case "EffectOutcomeRecorded": {
      const { outcome, effectId } = event as Shared<"EffectOutcomeRecorded">;
      return sql`
        UPDATE engine_effect SET state = ${effectState[(outcome as EffectOutcome).kind]},
          outcome_json = ${JSON.stringify(outcome)}
        WHERE effect_id = ${effectId}
      `.pipe(Effect.asVoid);
    }
    case "WakeArmed": {
      const armed = event as Shared<"WakeArmed">;
      return sql`
        INSERT INTO engine_wake (
          wake_id, owner_conversation_id, kind, due_at, cron, state, principal_json, payload_json,
          armed_seq
        ) VALUES (
          ${armed.wakeId}, ${armed.conversationId}, ${armed.kind}, ${armed.dueAt}, ${armed.cron},
          'armed', ${JSON.stringify(armed.principal)},
          ${JSON.stringify({ joins: armed.joins, text: armed.text })}, ${armed.seq}
        )
        ON CONFLICT (wake_id) DO UPDATE SET kind = excluded.kind, due_at = excluded.due_at,
          cron = excluded.cron, state = 'armed', principal_json = excluded.principal_json,
          payload_json = excluded.payload_json, fired_at = NULL, armed_seq = excluded.armed_seq,
          retry_at = NULL, fire_failures = 0
      `.pipe(Effect.asVoid);
    }
    case "WakeFired":
      return sql`
        UPDATE engine_wake SET state = 'fired', fired_at = ${event.at}
        WHERE wake_id = ${(event as Shared<"WakeFired">).wakeId}
      `.pipe(Effect.asVoid);
    case "WakeCancelled":
      return sql`
        UPDATE engine_wake SET state = 'cancelled'
        WHERE wake_id = ${(event as Shared<"WakeCancelled">).wakeId}
      `.pipe(Effect.asVoid);
    default:
      return Effect.void;
  }
};

const touchesWakes = (event: OwnerEvent) =>
  event._tag === "WakeArmed" || event._tag === "WakeFired" || event._tag === "WakeCancelled";

export const makeEngineStore = Effect.fn("makeEngineStore")(function* () {
  const sql = yield* SqlClient.SqlClient;
  // A load is the boot's long work when a history is folded: each page folded is its progress.
  const boot = yield* Effect.serviceOption(ServerCommandReadiness);
  const folded = Option.isSome(boot) ? boot.value.advance : Effect.void;
  const receipts = receiptsOf(sql);
  const storeError = (operation: string) => (cause: unknown) =>
    isEngineStoreError(cause) ? cause : new EngineStoreError({ operation, cause });

  const ownerStore = <
    S extends { readonly headSeq: number },
    C extends { readonly _tag: string },
    E extends OwnerEvent,
    D,
  >(
    domain: Domain<S, C, E, D>,
  ): OwnerStore<S, C, E, D> => {
    const key = snapshotKey(domain);
    const writeSnapshot = (owner: ConversationId, state: S) =>
      sql`
        INSERT INTO engine_snapshot (owner_id, key, seq, state_json)
        VALUES (${owner}, ${key}, ${state.headSeq}, ${jsonText(state)})
        ON CONFLICT (owner_id, key) DO UPDATE SET seq = excluded.seq,
          state_json = excluded.state_json
      `;
    const settleReceipt = (envelope: OwnerEnvelope<C>, result: CommandResult) =>
      sql`
        UPDATE engine_receipt SET status = ${result._tag === "Accepted" ? "accepted" : "rejected"},
          result_json = ${JSON.stringify(result)},
          result_seq = ${result._tag === "Accepted" ? result.seq : null}
        WHERE conversation_id = ${envelope.conversationId}
          AND command_id = ${envelope.commandId}
      `;

    const commitStep = Effect.fnUntraced(function* (input: OwnerCommitInput<S, C, D>) {
      const { envelope, decision, state, now } = input;
      const c = envelope.conversationId;
      const unchanged = (result: CommandResult, duplicate: boolean): OwnerCommitted<S, E> => ({
        result,
        events: [],
        state,
        duplicate,
        outboxChanged: false,
        wakesChanged: false,
      });

      const requestKey =
        envelope.requestKey ??
        // An owner that names no key delivers from sources whose id alone says what it is: a replay
        // of one may carry fresher particulars.
        domain.requestKey?.(envelope.principal, envelope.command);
      const reserved = yield* sql`
        INSERT INTO engine_receipt (conversation_id, command_id, status, at, request_key)
        VALUES (${c}, ${envelope.commandId}, 'pending', ${now}, ${requestKey ?? null})
        ON CONFLICT DO NOTHING
        RETURNING command_id
      `;
      if (reserved.length === 0) {
        return unchanged((yield* receipts.read(envelope, requestKey))!, true);
      }

      if (decision._tag === "Reject") {
        const result: CommandResult = { _tag: "Rejected", rejection: decision.rejection };
        yield* settleReceipt(envelope, result);
        return unchanged(result, false);
      }

      const [owner] = yield* sql<{ readonly head_seq: number }>`
        SELECT head_seq FROM engine_conversation WHERE conversation_id = ${c}
      `;
      const head = owner?.head_seq ?? 0;
      if (head !== state.headSeq) {
        return yield* new EngineStoreError({
          operation: "commit",
          cause: new Error(`stale state: stored head ${head}, actor head ${state.headSeq}`),
        });
      }

      const step = decision.step;
      const events = stamp<D, E>(head, envelope, step.events, now);
      // What the store writes, it must read back: a step whose event this build cannot encode (a
      // driver's body passed through unchecked) is refused whole, before anything is written.
      const unreadable = yield* Effect.exit(
        Effect.forEach(events, (event) => domain.encode(event), { discard: true }),
      );
      if (unreadable._tag === "Failure") {
        const result: CommandResult = {
          _tag: "Rejected",
          rejection: { reason: "invalid-signal", detail: String(unreadable.cause).slice(0, 500) },
        };
        yield* settleReceipt(envelope, result);
        return unchanged(result, false);
      }
      if (domain.reserve !== undefined) {
        const rejection = yield* Effect.provideService(
          domain.reserve(events),
          SqlClient.SqlClient,
          sql,
        );
        if (rejection !== undefined) {
          const result: CommandResult = { _tag: "Rejected", rejection };
          yield* settleReceipt(envelope, result);
          return unchanged(result, false);
        }
      }
      for (const event of events) {
        yield* sql`
          INSERT INTO engine_event (
            conversation_id, seq, type, v, at, command_id, run_id, payload_json
          ) VALUES (
            ${c}, ${event.seq}, ${event._tag}, ${event.v}, ${event.at}, ${event.commandId},
            ${domain.runOf(event)}, ${payloadOf(event)}
          )
        `;
      }

      let next = state;
      for (const event of events) {
        next = domain.evolve(next, event);
        yield* projectShared(sql, event);
        yield* Effect.provideService(domain.project(event, next), SqlClient.SqlClient, sql);
      }
      for (const detail of step.details) {
        yield* sql`
          INSERT INTO engine_item_detail (item_id, body) VALUES (${detail.itemId}, ${detail.body})
          ON CONFLICT (item_id) DO UPDATE SET body = excluded.body
        `;
        yield* dropSentRunOfItem(sql, detail.itemId);
      }
      for (const kept of step.data ?? []) {
        yield* sql`
          INSERT INTO engine_item_data (item_id, conversation_id, data_json, at)
          VALUES (${kept.itemId}, ${c}, ${jsonText(kept.data)}, ${now})
          ON CONFLICT (item_id) DO UPDATE SET data_json = excluded.data_json, at = excluded.at
        `;
      }

      const newHead = head + events.length;
      for (const effect of step.effects) {
        yield* sql`
          INSERT INTO engine_effect (
            effect_id, conversation_id, owner_kind, lane, kind, class, run_id, payload_json, state,
            attempt, available_at, cause_id, created_seq
          ) VALUES (
            ${effect.effectId}, ${c}, ${domain.kind}, ${effect.lane}, ${effect.kind},
            ${effect.class}, ${effect.runId}, ${jsonText(effect.payload ?? null)}, 'pending', 0,
            ${now}, ${envelope.commandId}, ${newHead}
          )
          ON CONFLICT (effect_id) DO NOTHING
        `;
      }

      const result = step.result;
      yield* settleReceipt(envelope, result);

      const agent = json(domain.rowAgent(next));
      // A step that recorded nothing (a no-op command) is no activity: the conversation keeps the
      // time it last moved, which its row's `at` and the menu's order read, and one nobody ever
      // sent to gets no row, or a message begun and dropped would stand in the menu as empty.
      const moved = events.length > 0 || step.effects.length > 0 ? 1 : 0;
      if (owner !== undefined || moved === 1)
        yield* sql`
        INSERT INTO engine_conversation (
          conversation_id, owner_kind, head_seq, updated_at, agent_json
        ) VALUES (${c}, ${domain.kind}, ${newHead}, ${now}, ${agent})
        ON CONFLICT (conversation_id) DO UPDATE SET head_seq = excluded.head_seq,
          updated_at = CASE WHEN ${moved} = 1 THEN excluded.updated_at
            ELSE engine_conversation.updated_at END,
          agent_json = excluded.agent_json
      `;
      if (crossesSnapshot(head, newHead)) yield* writeSnapshot(c, next);

      return {
        result,
        events,
        state: next,
        duplicate: false,
        outboxChanged:
          step.effects.length > 0 || events.some((event) => event._tag === "EffectOutcomeRecorded"),
        wakesChanged: events.some(touchesWakes),
      } satisfies OwnerCommitted<S, E>;
    });

    const readEvents = (owner: ConversationId, afterSeq: number, limit: number) =>
      sql<EventRow>`
        SELECT conversation_id, seq, type, v, at, command_id, payload_json FROM engine_event
        WHERE conversation_id = ${owner} AND seq > ${afterSeq}
        ORDER BY seq LIMIT ${limit}
      `.pipe(
        Effect.flatMap((rows) =>
          Effect.forEach(rows, (row) => Effect.flatMap(decodeRowFields(row), domain.decode)).pipe(
            Effect.mapError(storeError("event decode")),
          ),
        ),
      );

    const load = (owner: ConversationId) =>
      Effect.gen(function* () {
        const [row] = yield* sql<{ readonly state_json: string }>`
          SELECT state_json FROM engine_snapshot WHERE owner_id = ${owner} AND key = ${key}
        `;
        let state = domain.initial(owner);
        if (row !== undefined) state = (yield* decodeJson(row.state_json)) as S;
        // With no snapshot of this key (another state shape or epoch wrote the owner's), commit
        // writes one only when the head next crosses the cadence, so a quiet owner with a long history would fold all of it on
        // every load. The fold rewrites it every REFOLD_SNAPSHOT_EVERY events and at the head when
        // that crosses commit's cadence: the next load starts there, and a load cut short (a boot
        // killed for missing its budget) keeps what it folded. Any state folded from the stored
        // events is a valid snapshot at its head.
        let snapshotSeq = state.headSeq;
        for (;;) {
          const page = yield* readEvents(owner, state.headSeq, DEFAULT_EVENTS_PAGE);
          for (const event of page) state = domain.evolve(state, event);
          yield* folded;
          const last = page.length < DEFAULT_EVENTS_PAGE;
          if (
            last
              ? crossesSnapshot(snapshotSeq, state.headSeq)
              : state.headSeq - snapshotSeq >= REFOLD_SNAPSHOT_EVERY
          ) {
            yield* writeSnapshot(owner, state);
            snapshotSeq = state.headSeq;
          }
          if (last) return state;
        }
      }).pipe(Effect.mapError(storeError("load")));

    return {
      load,
      commit: (input) =>
        sql.withTransaction(commitStep(input)).pipe(Effect.mapError(storeError("commit"))),
      events: (owner, afterSeq, limit = DEFAULT_EVENTS_PAGE) =>
        readEvents(owner, afterSeq, limit).pipe(Effect.mapError(storeError("events"))),
    };
  };

  const conversations = ownerStore(conversationDomain);

  return EngineStore.of({
    load: conversations.load,
    commit: (input) => conversations.commit(input) as Effect.Effect<Committed, EngineStoreError>,
    taskTake: (taskId, conversationId) =>
      readTaskTake(sql, taskId, conversationId).pipe(Effect.mapError(storeError("task take"))),
    unbegunTakes: readUnbegunTakes(sql).pipe(Effect.mapError(storeError("unbegun takes"))),
    events: conversations.events,
    owner: (domain) => ownerStore(domain),
  });
});

export const layer = Layer.effect(EngineStore, makeEngineStore());

/** Replays only the tail visible to this reader. A reader never refreshes the store's snapshot. */
export const foldAtHead = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  owner: ConversationId,
  head: number,
  held: ConversationState | undefined,
) {
  let state = held;
  if (state === undefined || state.headSeq > head) {
    const [snapshot] = yield* sql<{ state_json: string; seq: number }>`
      SELECT state_json, seq FROM engine_snapshot
      WHERE owner_id = ${owner} AND key = ${snapshotKey(conversationDomain)} AND seq <= ${head}
    `;
    state =
      snapshot === undefined
        ? conversationDomain.initial(owner)
        : ((yield* decodeJson(snapshot.state_json)) as ConversationState);
    if (state.headSeq !== (snapshot?.seq ?? 0) || state.conversationId !== owner)
      state = conversationDomain.initial(owner);
  }
  while (state.headSeq < head) {
    const events = yield* sql<EventRow>`
      SELECT conversation_id, seq, type, v, at, command_id, payload_json FROM engine_event
      WHERE conversation_id = ${owner} AND seq > ${state.headSeq} AND seq <= ${head}
      ORDER BY seq LIMIT ${DEFAULT_EVENTS_PAGE}
    `;
    if (
      !events.length ||
      events[0]?.seq !== state.headSeq + 1 ||
      events.at(-1)?.seq !== state.headSeq + events.length
    )
      return yield* new EngineStoreError({
        operation: "read conversation",
        cause: "missing events",
      });
    for (const row of events)
      state = conversationDomain.evolve(
        state,
        yield* Effect.flatMap(decodeRowFields(row), conversationDomain.decode),
      );
  }
  return state;
});
