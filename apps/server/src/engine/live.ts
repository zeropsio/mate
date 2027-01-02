/**
 * The live engine: its runtime — the store and its migrations, the actors, the
 * outbox and its handlers, the live plane, the pump — and the `MateEngine` service over it.
 *
 * `start` boots it in the startup's reactor scope (`EngineBoot`), then watches what the providers
 * report of their accounts' usage (`usageWatch`) when the server feeds it. Sign-out closes sessions
 * opened on a signed-out instance (`CloseSession{signed-out}`).
 * A wake is the conversation's `ArmWake`, for the principal it names. A woken run's outcome is
 * read from the run the wake started. A conversation's view is read from its record and its
 * actor; its changes are its commits.
 *
 * @module engine/live
 */
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Random from "effect/Random";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import {
  BootId,
  type CallRecord,
  CommandId,
  type ThreadId,
  ConversationId,
  type Item,
  Principal,
  RunEnd,
  RunId,
  RunEndSource,
} from "@t3tools/contracts";

import {
  followUpRunsOf,
  latestMessageRun,
  messageLastWords,
  replyRun as readReplyRun,
  type RunEndRow,
} from "./read/messageRuns.ts";
import { loginBrief } from "./domain/loginBrief.ts";
import { makeAdmit } from "./effects/admission.ts";
import { turnRun } from "./read/turnRun.ts";
import { makeEngineUpdateDrain } from "./updateDrain.ts";
import * as ConversationsModule from "./Conversations.ts";
import { Conversations } from "./Conversations.ts";
import { bootEngine } from "./EngineBoot.ts";
import * as EngineSignalsModule from "./EngineSignals.ts";
import * as EffectsModule from "./effects/index.ts";
import {
  AgentDesignWrites,
  AgentWorkspace,
  MessagePictures,
  ProviderUsageFeed,
  TurnsAsked,
} from "./ports.ts";
import * as LiveBusModule from "./LiveBus.ts";
import {
  DeliveryUnrecorded,
  EventsUnreadable,
  MateEngine,
  SessionsNotStopped,
  ViewUnreadable,
  WakeRefused,
  type MateEngineService,
} from "./MateEngine.ts";
import {
  readConversationLeases,
  readOriginAsks,
  readValueAsks,
  readMateTurn,
  type ConversationList,
} from "./read/conversationView.ts";
import { activeRun, closedByKey } from "./domain/state.ts";
import { goesOnIn } from "./read/goesOn.ts";
import * as EffectOutboxModule from "./outbox/EffectOutbox.ts";
import * as TurnPumpModule from "./pump/TurnPump.ts";
import * as EngineStoreModule from "./store/EngineStore.ts";
import { runEngineMigrations } from "./store/migrations.ts";
import { markLoaderReady, whileWatchdogExtends } from "../update/UpdateCandidate.ts";
import { recoverV1HistoryAtStart } from "./history/v1Recover.ts";
import { watchProviderUsage } from "./usageWatch.ts";
import { watchAgentDesignWrites } from "./designWrites.ts";
import { makeEngineWire, type EngineWireOptions } from "./wire/EngineWire.ts";
import { makeHeldConversations } from "./read/heldConversations.ts";
import { readRecordTexts, type RecordText } from "./read/recordTexts.ts";
import { conversationCodeFolder } from "@t3tools/client-runtime/zerops/gitTab";
import { readAskedIn } from "./read/askedIn.ts";
import { readLastDrawn } from "./read/lastDrawn.ts";
import { drawingItems } from "./read/drawingItems.ts";
import { saidInRun } from "./read/saidInRun.ts";
import { readProposalCards } from "./read/proposalCards.ts";
import { readScheduleAsks } from "./read/scheduleAsks.ts";
import { readSendCards } from "./read/sendCards.ts";

const ENGINE = { kind: "engine" } as const;

const decodeEnd = Schema.decodeUnknownEffect(Schema.fromJsonString(RunEnd));
const decodeSource = Schema.decodeUnknownEffect(RunEndSource);
const decodePrincipal = Schema.decodeUnknownEffect(Schema.fromJsonString(Principal));
/** A call record as {@link MateEngineService.finishedCalls} reads it: its state, input and result. */
const decodeFinishedCall = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      state: Schema.optionalKey(Schema.Unknown),
      shows: Schema.optionalKey(Schema.Unknown),
      result: Schema.optionalKey(
        Schema.NullOr(
          Schema.Struct({
            toolName: Schema.optionalKey(Schema.Unknown),
            resultText: Schema.optionalKey(Schema.Unknown),
          }),
        ),
      ),
    }),
  ),
);

interface CallDataRow {
  readonly item_id: string;
  readonly data_json: string;
  readonly at: number;
  readonly body_json: string;
}

/** The run `runOf` found, the runs carrying a message's work on to it, and whether it awaits an answer. */
interface FoundRun {
  readonly row: RunEndRow;
  readonly carriers: ReadonlyArray<string>;
  readonly awaitsAnswer: boolean;
}

export interface LiveEngineOptions {
  readonly conversations?: ConversationsModule.ConversationsOptions;
  readonly wire?: EngineWireOptions;
}

const makeLiveMateEngine = (options: LiveEngineOptions = {}) =>
  Effect.gen(function* () {
    const conversations = yield* Conversations;
    const signals = yield* EngineSignalsModule.EngineSignals;
    const live = yield* LiveBusModule.LiveBus;
    const usageFeed = yield* Effect.serviceOption(ProviderUsageFeed);
    const designWrites = yield* Effect.serviceOption(AgentDesignWrites);
    const turnsAsked = yield* Effect.serviceOption(TurnsAsked);
    const sql = yield* SqlClient.SqlClient;
    const pump = yield* TurnPumpModule.TurnPump;
    const context = yield* Effect.context<
      | TurnPumpModule.TurnPump
      | Conversations
      | EffectOutboxModule.EffectOutbox
      | import("./outbox/EffectWorker.ts").EffectHandlers
      | EngineSignalsModule.EngineSignals
      | import("./ports.ts").RestartEvidence
      | SqlClient.SqlClient
    >();

    const boot: MateEngineService["boot"] = () =>
      Effect.gen(function* () {
        const bootId = BootId.make(
          `boot-${yield* Clock.currentTimeMillis}-${yield* Random.nextIntBetween(0, 1_000_000)}`,
        );
        const booted = yield* bootEngine(bootId);
        yield* Effect.logInfo("Mate engine: booted", booted.report);
        const open = Effect.gen(function* () {
          const openAt = yield* Clock.currentTimeMillis;
          yield* booted.open;
          if (Option.isSome(usageFeed)) {
            yield* Effect.forkScoped(watchProviderUsage(usageFeed.value));
          }
          if (Option.isSome(designWrites)) {
            yield* Effect.forkScoped(watchAgentDesignWrites(designWrites.value));
          }
          yield* Effect.logInfo("Mate engine: on", {
            bootId,
            openMs: (yield* Clock.currentTimeMillis) - openAt,
          });
        }).pipe(Effect.provide(context));
        return open;
      }).pipe(Effect.provide(context));

    const stopSessionsOn: MateEngineService["stopSessionsOn"] = (
      instanceIds,
      _cause,
      openedBefore,
    ) =>
      Effect.gen(function* () {
        let failed: Cause.Cause<unknown> | undefined;
        const now = yield* Clock.currentTimeMillis;
        const rows = yield* sql<{
          readonly conversation_id: string;
          readonly session_id: string;
          readonly opened_at: number;
        }>`
          SELECT conversation_id, session_id, opened_at FROM engine_session WHERE state = 'open'
        `;
        for (const row of rows) {
          if (
            openedBefore !== undefined &&
            DateTime.formatIso(DateTime.makeUnsafe(row.opened_at)) >= openedBefore
          )
            continue;
          const conversation = ConversationId.make(row.conversation_id);
          yield* Effect.gen(function* () {
            const { session, agent } = yield* conversations.state(conversation);
            if (session?.id !== row.session_id) return;
            const instanceId = session.instanceId ?? agent?.instanceId;
            if (instanceId === undefined || !instanceIds.includes(instanceId)) return;
            yield* conversations.tell({
              commandId: CommandId.make(`sign-out:${conversation}:${now}`),
              conversationId: conversation,
              principal: ENGINE,
              command: { _tag: "CloseSession", reason: "signed-out" },
            });
          }).pipe(
            Effect.catchCause((cause) => {
              failed = cause;
              return Effect.void;
            }),
          );
        }
        if (failed !== undefined) return yield* new SessionsNotStopped({ cause: failed });
      }).pipe(
        Effect.catchTags({ SqlError: (cause) => Effect.fail(new SessionsNotStopped({ cause })) }),
      );

    const replaceTools: MateEngineService["replaceTools"] = (generation) =>
      Effect.gen(function* () {
        let every = true;
        const rows = yield* sql<{ readonly conversation_id: string }>`
          SELECT DISTINCT conversation_id FROM engine_session WHERE state = 'open'
        `;
        for (const row of rows) {
          const conversation = ConversationId.make(row.conversation_id);
          // One conversation that cannot take it never keeps the others on the old tools.
          yield* conversations
            .tell({
              commandId: CommandId.make(`tools:${conversation}:${generation}`),
              conversationId: conversation,
              principal: ENGINE,
              command: { _tag: "ReplaceTools" },
            })
            .pipe(
              Effect.catchCause((cause) => {
                every = false;
                return Effect.logWarning(`Mate engine: ${conversation} kept its old tools`, cause);
              }),
            );
        }
        return every;
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: replaced tools did not reach every session", cause).pipe(
            Effect.as(false),
          ),
        ),
      );

    const wake: MateEngineService["wake"] = (request) =>
      conversations
        .ask({
          commandId: CommandId.make(
            `wake:${request.kind}:${request.key}:${request.dueAt ?? request.cron ?? "now"}`,
          ),
          conversationId: request.conversationId,
          principal: request.principal,
          command: {
            _tag: "ArmWake",
            kind: request.kind,
            key: request.key,
            text: request.text,
            ...(request.dueAt === undefined ? {} : { dueAt: request.dueAt }),
            ...(request.cron === undefined ? {} : { cron: request.cron }),
            ...(request.joins === undefined ? {} : { joins: request.joins }),
            ...(request.about === undefined ? {} : { about: request.about }),
            ...(request.rearm === true ? { rearm: true } : {}),
          },
        })
        .pipe(
          Effect.flatMap((accepted) =>
            accepted.wakeId === undefined
              ? Effect.fail(new WakeRefused({ message: "The engine armed no wake." }))
              : Effect.succeed({ wakeId: accepted.wakeId }),
          ),
          Effect.catchTags({
            CommandRejected: (rejected) =>
              Effect.fail(
                new WakeRefused({
                  message:
                    rejected.rejection.detail ??
                    `The wake was refused (${String(rejected.rejection.reason)}).`,
                }),
              ),
          }),
          Effect.catchTags({
            EngineStoreError: () =>
              Effect.fail(new WakeRefused({ message: "The engine could not record the wake." })),
            EngineDecideFailed: () =>
              Effect.fail(new WakeRefused({ message: "The engine could not record the wake." })),
          }),
        );

    const wakesOf: MateEngineService["wakesOf"] = (kind) =>
      sql<{
        readonly wake_id: string;
        readonly owner_conversation_id: string;
        readonly principal_json: string;
        readonly due_at: number;
      }>`
        SELECT wake_id, owner_conversation_id, principal_json, due_at FROM engine_wake
        WHERE kind = ${kind} AND state = 'armed'
      `.pipe(
        Effect.flatMap((rows) =>
          Effect.forEach(rows, (row) =>
            Effect.map(decodePrincipal(row.principal_json), (principal) => {
              const conversationId = ConversationId.make(row.owner_conversation_id);
              const prefix = `${conversationId}/w/${kind}/`;
              return {
                conversationId,
                key: row.wake_id.startsWith(prefix) ? row.wake_id.slice(prefix.length) : "",
                principal,
                dueAt: row.due_at,
              };
            }),
          ),
        ),
        Effect.mapError(
          (cause) => new EngineStoreModule.EngineStoreError({ operation: "wakes.of", cause }),
        ),
      );

    const wakeHeld: MateEngineService["wakeHeld"] = (kind, key) =>
      sql<{ readonly found: number }>`
        SELECT 1 AS found FROM engine_wake
        WHERE kind = ${kind} AND wake_id = owner_conversation_id || '/w/' || kind || '/' || ${key}
        LIMIT 1
      `.pipe(
        Effect.map((rows) => rows.length > 0),
        Effect.mapError(
          (cause) => new EngineStoreModule.EngineStoreError({ operation: "wakes.held", cause }),
        ),
      );

    const finishedCalls: MateEngineService["finishedCalls"] = (naming) =>
      // Only the records whose stored text holds the text, as JSON writes it: a scan of the bytes,
      // never a parse of every record.
      sql<{
        readonly conversation_id: string;
        readonly body_json: string;
        readonly principal_json: string | null;
      }>`
        SELECT i.conversation_id, i.body_json, r.principal_json FROM engine_item i
        LEFT JOIN engine_run r ON r.run_id = i.run_id
        WHERE i.kind = 'call' AND instr(i.body_json, ${JSON.stringify(naming).slice(1, -1)}) > 0
        ORDER BY i.at DESC, i.opened_seq DESC
      `.pipe(
        Effect.flatMap((rows) =>
          Effect.forEach(rows, (row) =>
            Effect.gen(function* () {
              const body = yield* decodeFinishedCall(row.body_json);
              const toolName = body.result?.toolName;
              const resultText = body.result?.resultText;
              if (
                body.state !== "done" ||
                typeof toolName !== "string" ||
                typeof resultText !== "string"
              ) {
                return [];
              }
              const principal =
                row.principal_json === null ? null : yield* decodePrincipal(row.principal_json);
              return [
                {
                  conversationId: ConversationId.make(row.conversation_id),
                  principal,
                  toolName,
                  shows: body.shows,
                  resultText,
                },
              ];
            }),
          ),
        ),
        Effect.map((found) => found.flat()),
        Effect.mapError(
          (cause) => new EngineStoreModule.EngineStoreError({ operation: "calls.finished", cause }),
        ),
      );

    const runOutcome: MateEngineService["runOutcome"] = (wakeId) =>
      sql<{ readonly run_id: string; readonly end_json: string; readonly end_source: string }>`
        SELECT run_id, end_json, end_source FROM engine_run
        WHERE json_extract(trigger_json, '$.wakeId') = ${wakeId} AND end_json IS NOT NULL
        ORDER BY ordinal DESC LIMIT 1
      `.pipe(
        Effect.flatMap((rows) => {
          const row = rows[0];
          if (row === undefined) return Effect.succeed(undefined);
          return Effect.all({
            end: decodeEnd(row.end_json),
            source: decodeSource(row.end_source),
          }).pipe(
            Effect.map(({ end, source }) => ({
              wakeId,
              runId: RunId.make(row.run_id),
              end,
              source,
            })),
          );
        }),
        Effect.orElseSucceed(() => undefined),
      );

    const assignAgent: MateEngineService["assignAgent"] = (conversationId, agent) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        yield* conversations.ask({
          commandId: CommandId.make(`assign:${agent.instanceId}:${now}`),
          conversationId,
          principal: ENGINE,
          command: { _tag: "AssignAgent", agent },
        });
        return true;
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: an agent could not be given", cause).pipe(
            Effect.as(false),
          ),
        ),
      );

    const callProgress: MateEngineService["callProgress"] = (call, progress) =>
      Effect.gen(function* () {
        if ("itemId" in call) {
          yield* live.progress(call.conversationId, call.itemId, progress);
          return call;
        }
        const conversation = TurnPumpModule.conversationOfThread(call.providerThread);
        if (conversation === undefined) return undefined;
        // Progress first goes onto the call while it runs; it is cleared (`null`) from the latest
        // such call whatever its state, since the record may have closed it first.
        const [open] = yield* sql<{ readonly item_id: string }>`
          SELECT item_id FROM engine_item
          WHERE conversation_id = ${conversation} AND kind = 'call'
            ${progress === null ? sql`` : sql`AND state = 'open'`}
            AND json_extract(body_json, '$.tool.name') = ${call.toolName}
          ORDER BY opened_seq DESC LIMIT 1
        `;
        if (open === undefined) return undefined;
        yield* live.progress(conversation, open.item_id, progress);
        return { conversationId: conversation, itemId: open.item_id };
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: a call's progress could not be shown", cause).pipe(
            Effect.as(undefined),
          ),
        ),
      );

    const itemOfCall: MateEngineService["itemOfCall"] = (providerThread, callId) =>
      Effect.gen(function* () {
        const conversation = TurnPumpModule.conversationOfThread(providerThread);
        if (conversation === undefined) return undefined;
        // Only the host on that very thread knows its calls: an older generation's is gone.
        const host = yield* pump.existing(conversation);
        if (host === undefined || host.thread !== providerThread) return undefined;
        const key = yield* host.itemOfNative(callId);
        if (key === undefined) return undefined;
        const state = yield* conversations.state(conversation);
        const itemId =
          Object.values(state.items).find((item) => item.key === key)?.id ??
          closedByKey(state, key)?.item.itemId;
        return itemId === undefined ? undefined : { conversationId: conversation, itemId };
      }).pipe(Effect.orElseSucceed(() => undefined));

    const callData: MateEngineService["callData"] = (conversationId, find) =>
      ("itemIds" in find
        ? find.itemIds.length === 0
          ? Effect.succeed<ReadonlyArray<CallDataRow>>([])
          : sql<CallDataRow>`
              SELECT d.item_id, d.data_json, d.at, i.body_json FROM engine_item_data d
              JOIN engine_item i ON i.item_id = d.item_id
              WHERE d.conversation_id = ${conversationId} AND ${sql.in("d.item_id", find.itemIds)}
              ORDER BY i.opened_seq
            `
        : // Only the records whose stored text holds the text, as JSON writes it: a scan of
          // the bytes, never a parse of every record.
          sql<CallDataRow>`
            SELECT d.item_id, d.data_json, d.at, i.body_json FROM engine_item_data d
            JOIN engine_item i ON i.item_id = d.item_id
            WHERE d.conversation_id = ${conversationId}
              AND instr(d.data_json, ${JSON.stringify(find.naming).slice(1, -1)}) > 0
            ORDER BY i.opened_seq
          `
      ).pipe(
        Effect.map((rows) =>
          rows.map((row) => {
            const body = JSON.parse(row.body_json) as { readonly state?: unknown };
            return {
              itemId: row.item_id,
              state: typeof body.state === "string" ? body.state : "unknown",
              at: row.at,
              data: JSON.parse(row.data_json) as CallRecord,
            };
          }),
        ),
        Effect.orElseSucceed(() => []),
      );

    /**
     * Whether a run's words reached the agent: it started; or no send of it was ever tried, or
     * every one was refused undelivered (provably never); else a send may have arrived.
     */
    const reachedAgent = (row: RunEndRow) =>
      row.started_at !== null
        ? Effect.succeed<boolean | "unknown">(true)
        : sql<{ readonly state: string; readonly outcome_json: string | null }>`
            SELECT state, outcome_json FROM engine_effect
            WHERE run_id = ${row.run_id} AND kind = 'provider.send'
          `.pipe(
            Effect.map((sends): boolean | "unknown" =>
              sends.every((send) => {
                // A send not settled, cut by a restart or closed mid-way may have arrived.
                if (send.outcome_json === null) return false;
                const outcome = JSON.parse(send.outcome_json) as {
                  readonly kind?: unknown;
                  readonly undelivered?: unknown;
                };
                // As decide reads it: a failed send that names no doubt was refused.
                return (
                  outcome.kind === "failed" &&
                  (outcome.undelivered === true || outcome.undelivered === undefined)
                );
              })
                ? false
                : "unknown",
            ),
          );

    /**
     * The agent's last words said whole in the runs a Mate's message started and the runs that
     * carry its work on, and the note that said them; none when none. The agent's own turns on its
     * work are not its runs: what they say goes back as follow-ups (`followUpRuns`).
     */
    const messageWords = (
      find: { readonly conversationId: ConversationId; readonly messageId: string },
      carriers: ReadonlyArray<string>,
    ) => Effect.provideService(messageLastWords(find, carriers), SqlClient.SqlClient, sql);

    const askedIn: MateEngineService["askedIn"] = (messageId) =>
      Effect.provideService(readAskedIn(messageId), SqlClient.SqlClient, sql).pipe(
        Effect.orElseSucceed(() => undefined),
      );

    const sendCards: MateEngineService["sendCards"] = (conversationId, after) =>
      readSendCards(conversationId, after).pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.catch((cause) =>
          Effect.logWarning("engine: the cards to send could not be read", cause).pipe(
            Effect.as({ cards: [], upTo: after }),
          ),
        ),
      );

    const proposalCards: MateEngineService["proposalCards"] = (conversationId, held) =>
      readProposalCards(conversationId, held).pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.catch((cause) =>
          Effect.logWarning("engine: the proposed changes could not be read", cause).pipe(
            Effect.as(held),
          ),
        ),
      );

    const scheduleAsks: MateEngineService["scheduleAsks"] = (conversationId, held) =>
      readScheduleAsks(conversationId, held).pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.catch((cause) =>
          Effect.logWarning("engine: the proposed schedules could not be read", cause).pipe(
            Effect.as(held),
          ),
        ),
      );

    const lastDrawn: MateEngineService["lastDrawn"] = (conversationId) =>
      readLastDrawn(conversationId).pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        // Unread, a start names no item and its card stands at the end: said, not swallowed.
        Effect.catch((cause) =>
          Effect.logWarning("engine: the last drawn item could not be read", cause).pipe(
            Effect.as(undefined),
          ),
        ),
      );

    /**
     * Whether the run is the one the message opened (never a run carrying its work on), and
     * whether any run of it reached the agent.
     */
    const messageRuns = (
      find: { readonly conversationId: ConversationId; readonly messageId: string },
      runId: string,
    ) =>
      sql<{ readonly trigger_kind: string | null; readonly reached: number }>`
        SELECT
          (SELECT json_extract(trigger_json, '$.kind') FROM engine_run
            WHERE run_id = ${runId} AND json_extract(principal_json, '$.kind') = 'mate'
              AND json_extract(principal_json, '$.messageId') = ${find.messageId})
            AS trigger_kind,
          EXISTS (
            SELECT 1 FROM engine_run
            WHERE conversation_id = ${find.conversationId}
              AND json_extract(principal_json, '$.kind') = 'mate'
              AND json_extract(principal_json, '$.messageId') = ${find.messageId}
              AND started_at IS NOT NULL
          ) AS reached
      `.pipe(
        Effect.map(([row]) => ({
          opened: row?.trigger_kind === "person",
          reached: row?.reached === 1,
        })),
      );

    /**
     * The run a Mate's message is on: the latest it started, never the agent's own turn on its
     * work, then each run its work goes on in (`goesOnIn`), with those carriers; and whether that
     * run's work waits on its person's answer to a question asked again by message.
     */
    const messageRun = (find: {
      readonly conversationId: ConversationId;
      readonly messageId: string;
    }) =>
      Effect.gen(function* () {
        let row: RunEndRow | undefined = yield* Effect.provideService(
          latestMessageRun(find),
          SqlClient.SqlClient,
          sql,
        );
        const carriers: Array<string> = [];
        while (row !== undefined && row.end_json !== null) {
          const asked = yield* sql<{ readonly state: string; readonly by_send: string | null }>`
            SELECT state, json_extract(answer_json, '$.bySend') AS by_send FROM engine_request
            WHERE conversation_id = ${find.conversationId} AND run_id = ${row.run_id}
              AND kind = 'question' AND json_extract(ask_json, '$.dismissible') = 1
            ORDER BY seq
          `;
          const on = goesOnIn(
            yield* decodeEnd(row.end_json),
            asked.map((request) => ({
              state: request.state,
              bySend: request.by_send === null ? null : RunId.make(request.by_send),
            })),
          );
          if (on === undefined) break;
          if (on.kind === "asked") return { row, carriers, awaitsAnswer: true } satisfies FoundRun;
          const [next] = yield* sql<RunEndRow>`
            SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
            WHERE run_id = ${on.runId}
          `;
          if (next === undefined) break;
          carriers.push(next.run_id);
          row = next;
        }
        return row === undefined
          ? undefined
          : ({ row, carriers, awaitsAnswer: false } satisfies FoundRun);
      });

    const followUpRuns: MateEngineService["followUpRuns"] = (find) =>
      followUpRunsOf(find).pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.orElseSucceed(() => []),
      );

    const replyRun: MateEngineService["replyRun"] = (find) =>
      Effect.provideService(readReplyRun(find), SqlClient.SqlClient, sql).pipe(
        // Unread is as not run yet: the reply stays owed and is looked at again.
        Effect.catch((cause) =>
          Effect.logWarning("engine: a comment's run could not be read", cause).pipe(
            Effect.as(undefined),
          ),
        ),
      );

    const runOf: MateEngineService["runOf"] = (find) => {
      const found =
        "messageId" in find
          ? messageRun(find)
          : Effect.map(
              "wakeId" in find
                ? sql<RunEndRow>`
            SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
            WHERE json_extract(trigger_json, '$.wakeId') = ${find.wakeId}
            ORDER BY ordinal DESC LIMIT 1
          `
                : "providerTurnId" in find
                  ? Effect.map(
                      Effect.provideService(turnRun(find.providerTurnId), SqlClient.SqlClient, sql),
                      (row) => (row === undefined ? [] : [row]),
                    )
                  : sql<RunEndRow>`
            SELECT run_id, end_json, end_source, started_at, principal_json, stop_asked_json FROM engine_run
            WHERE conversation_id = ${find.conversationId}
              AND json_extract(principal_json, '$.kind') = 'task'
              AND json_extract(principal_json, '$.taskId') = ${find.taskId}
            ORDER BY ordinal DESC LIMIT 1
          `,
              (rows) =>
                rows[0] === undefined
                  ? undefined
                  : { row: rows[0], carriers: [], awaitsAnswer: false },
            );
      return Effect.flatMap(found, (run: FoundRun | undefined) => {
        if (run === undefined) return Effect.succeed(undefined);
        const { row, carriers, awaitsAnswer } = run;
        return Effect.all({
          end: row.end_json === null ? Effect.succeed(null) : decodeEnd(row.end_json),
          source: row.end_source === null ? Effect.succeed(null) : decodeSource(row.end_source),
          principal: decodePrincipal(row.principal_json),
          reachedAgent: reachedAgent(row),
          // Read once its run ended: what its asker hears back, never mid-run.
          lastWords:
            "messageId" in find && row.end_json !== null
              ? messageWords(find, carriers)
              : Effect.succeed(undefined),
          message: "messageId" in find ? messageRuns(find, row.run_id) : Effect.succeed(undefined),
        }).pipe(
          Effect.map(({ end, source, principal, reachedAgent, lastWords, message }) => ({
            runId: RunId.make(row.run_id),
            end,
            source,
            principal,
            reachedAgent,
            ...(row.stop_asked_json === null ? {} : { stopAsked: true as const }),
            ...(lastWords === undefined ? {} : { lastWords }),
            ...(message === undefined ? {} : { message }),
            ...(awaitsAnswer ? { awaitsAnswer: true as const } : {}),
          })),
        );
      }).pipe(Effect.orElseSucceed(() => undefined));
    };

    const admit = yield* makeAdmit;
    const store = yield* EngineStoreModule.EngineStore;
    const workspace = yield* AgentWorkspace;

    const deliver: MateEngineService["deliver"] = (conversationId, command, commandId, principal) =>
      conversations
        .tell({ commandId, conversationId, principal, command })
        .pipe(
          Effect.mapError(
            (error) => new DeliveryUnrecorded({ conversationId, message: error.message }),
          ),
        );

    const eventsAfter: MateEngineService["eventsAfter"] = (conversationId, afterSeq, limit) =>
      store
        .events(conversationId, afterSeq, limit)
        .pipe(Effect.mapError(() => new EventsUnreadable({ conversationId })));

    // One held list for the wire and every in-process reader: a commit reads its conversation once.
    const listed = yield* makeHeldConversations;
    const wire = yield* makeEngineWire({
      ...options.wire,
      pictures: yield* MessagePictures,
      listed,
    });
    const updateDrain = yield* makeEngineUpdateDrain;
    // Sliding: a listener that falls behind misses an opening, never holds one up.
    const opened = yield* PubSub.sliding<ConversationId>(64);

    return MateEngine.of({
      worksFor: (id) =>
        Option.isSome(turnsAsked) ? turnsAsked.value.openFor(id) : Effect.succeed(null),
      ...(updateDrain === undefined ? {} : { updateDrain }),
      wire: {
        ...wire,
        subscribe: (input, caller) =>
          Stream.unwrap(
            Effect.as(PubSub.publish(opened, input.conversationId), wire.subscribe(input, caller)),
          ),
      },
      opened: Stream.fromPubSub(opened),
      boot,
      conversations: listed.current.pipe(
        Effect.map(({ views, unread }): ConversationList => ({
          views,
          unread,
          complete: unread.length === 0,
        })),
        // The listing itself failed: nothing is known, nothing is "none".
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: the conversations could not be listed", cause).pipe(
            Effect.as({ views: [], unread: [], complete: false }),
          ),
        ),
      ),
      leases: readConversationLeases.pipe(
        Effect.provideService(Conversations, conversations),
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.catchCause((cause) =>
          Effect.logWarning(
            "Mate engine: the conversations' leases could not be listed",
            cause,
          ).pipe(Effect.as({ leases: [], complete: false })),
        ),
      ),
      originOpened: conversations.originOpened,
      originAsks: (repo, url) =>
        readOriginAsks(repo, url).pipe(
          Effect.provideService(Conversations, conversations),
          Effect.provideService(SqlClient.SqlClient, sql),
          Effect.catchCause((cause) =>
            Effect.logWarning("Mate engine: the conversations' origin asks could not be listed", {
              repo,
              cause,
            }).pipe(Effect.as({ conversationIds: [], complete: false })),
          ),
        ),
      valueAsks: (only) =>
        readValueAsks(only).pipe(
          Effect.provideService(Conversations, conversations),
          Effect.provideService(SqlClient.SqlClient, sql),
          Effect.catchCause((cause) =>
            Effect.logWarning(
              "Mate engine: the conversations' asks for a value could not be listed",
              cause,
            ).pipe(Effect.as([])),
          ),
        ),
      assetContext: (thread) => {
        const id = TurnPumpModule.conversationOfThread(thread) ?? ConversationId.make(thread);
        return Effect.gen(function* () {
          const rows = yield* sql`
            SELECT 1 FROM engine_conversation
            WHERE conversation_id = ${id} AND owner_kind = 'conversation' LIMIT 1
          `;
          if (rows.length === 0) return undefined;
          const workspaceRoot = (yield* workspace.of(id)).cwd;
          // The folder the chat joins a relative picture to: the sole lease's checkout.
          const leases = yield* conversations.state(id).pipe(
            Effect.map((state) => state.leases.map(({ lease }) => lease)),
            Effect.orElseSucceed(() => []),
          );
          return {
            workspaceRoot,
            markdownRoot: conversationCodeFolder({ workspaceRoot, leases, worktreePath: null }),
            ownsThread: (owner: ThreadId) =>
              (TurnPumpModule.conversationOfThread(owner) ?? owner) === id,
            recordTexts: (needles: ReadonlyArray<string>) =>
              readRecordTexts(id, needles).pipe(
                Effect.provideService(SqlClient.SqlClient, sql),
                Effect.catchCause((cause) =>
                  Effect.logWarning(
                    "Mate engine: a conversation's record could not be read",
                    cause,
                  ).pipe(Effect.as<ReadonlyArray<RecordText>>([])),
                ),
              ),
          };
        }).pipe(Effect.mapError(() => new ViewUnreadable({ conversationId: id })));
      },
      // The held view: a reader following commits reads nothing the held list has not read.
      conversation: (id) =>
        listed
          .view(id)
          .pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("Mate engine: a view could not be read", cause).pipe(
                Effect.andThen(Effect.fail(new ViewUnreadable({ conversationId: id }))),
              ),
            ),
          ),
      changes: Stream.fromPubSub(signals.commits),
      drawingItems: (id) =>
        drawingItems(id).pipe(
          Effect.provideService(SqlClient.SqlClient, sql),
          Effect.catchCause((cause) =>
            Effect.logWarning(
              "Mate engine: a conversation's drawing could not be read",
              cause,
            ).pipe(Effect.as<ReadonlyArray<Item>>([])),
          ),
        ),
      activeWords: (id) =>
        conversations.state(id).pipe(
          Effect.map(activeRun),
          Effect.flatMap((run) =>
            run === undefined
              ? Effect.succeed(undefined)
              : saidInRun(id, run.id).pipe(Effect.map((said) => ({ run, said }))),
          ),
          Effect.provideService(SqlClient.SqlClient, sql),
          Effect.catchCause((cause) =>
            Effect.logWarning(
              "Mate engine: what the person said into a run could not be read",
              cause,
            ).pipe(Effect.as("unreadable" as const)),
          ),
        ),
      inventoryChanges: conversations.inventoryChanges,
      turnChanges: conversations.turnChanges,
      runEnds: conversations.runEnds,
      turn: readMateTurn.pipe(
        Effect.provideService(SqlClient.SqlClient, sql),
        Effect.catchCause((cause) =>
          Effect.logWarning("Mate engine: whether a run works could not be read", cause).pipe(
            Effect.as(undefined),
          ),
        ),
      ),
      stopSessionsOn,
      replaceTools,
      wake,
      runOutcome,
      wakesOf,
      wakeHeld,
      finishedCalls,
      assignAgent,
      callProgress,
      itemOfCall,
      callData,
      askedIn,
      sendCards,
      proposalCards,
      scheduleAsks,
      lastDrawn,
      runOf,
      followUpRuns,
      replyRun,
      deliver,
      loginBrief: (conversationId, runId, take, signedAt) =>
        Effect.gen(function* () {
          const state = yield* conversations.state(conversationId);
          const now = yield* Clock.currentTimeMillis;
          const brief = loginBrief(state, runId, now);
          if (brief === undefined || brief.take !== take) return;
          const again = { commandId: brief.commandId, principal: brief.principal };
          if (signedAt === undefined) return again;
          const at = Date.parse(signedAt[brief.loginId] ?? "");
          if (!(at > brief.refusedAt && at <= now)) return;
          const { refused } = yield* admit({ ...brief, briefLogin: brief.loginId });
          if (refused !== null) return;
          return again;
        }),
      taskTake: store.taskTake,
      unbegunTakes: store.unbegunTakes,
      eventsAfter,
      owner: (domain) => Option.some(conversations.owner(domain)),
      generation: (conversationId) =>
        conversations.state(conversationId).pipe(
          Effect.map((state) => state.threadGeneration),
          Effect.orElseSucceed(() => undefined),
        ),
    });
  });

/**
 * The engine's runtime on the server's SQLite, its own migrations first. It needs the provider
 * (ProviderService and the SPI bus), the workspace history and the ports.
 */
const engineRuntimeLayer = (options: LiveEngineOptions = {}) =>
  EffectsModule.layer.pipe(
    Layer.provideMerge(TurnPumpModule.layer),
    Layer.provideMerge(
      Layer.mergeAll(
        ConversationsModule.layer(options.conversations),
        EffectOutboxModule.layer,
        LiveBusModule.layer,
      ),
    ),
    // V1's threads come into the engine whole before any conversation loads (engine/history/v1Recover).
    Layer.provideMerge(Layer.effectDiscard(recoverV1HistoryAtStart)),
    Layer.provideMerge(Layer.mergeAll(EngineStoreModule.layer, EngineSignalsModule.layer)),
    // The engine cannot run on tables it could not migrate: the server stops there.
    Layer.provideMerge(
      Layer.orDie(
        Layer.effectDiscard(
          whileWatchdogExtends(runEngineMigrations()).pipe(
            Effect.andThen(markLoaderReady("engine-migrations")),
          ),
        ),
      ),
    ),
  );

/** The live `MateEngine` over its runtime. */
export const liveEngineLayer = (options: LiveEngineOptions = {}) =>
  Layer.effect(MateEngine, makeLiveMateEngine(options)).pipe(
    Layer.provideMerge(engineRuntimeLayer(options)),
  );
