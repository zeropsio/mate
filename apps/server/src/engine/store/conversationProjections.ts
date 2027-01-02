/**
 * A conversation's projections: what each of its events changes in the tables its clients read
 * (`engine_run`, `engine_item`, `engine_request`, `engine_session`), written by the store in the
 * step's transaction. The outbox's settled rows and the wakes are the store's, for every owner.
 *
 * @module engine/store/conversationProjections
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import type { KnownEngineEvent, RunId } from "@t3tools/contracts";

import { messageAbout, runAbout, type ConversationState } from "../domain/state.ts";
import { releaseTaskTake } from "./takenTaskHolds.ts";
import { dropSentRun, dropSentRunOfRequest } from "./runSent.ts";
import { tallyDrew, tallyItem } from "./runTally.ts";

const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value));

/** What a run is known to work on as its record keeps it (`Run.about`); none known: none kept. */
const aboutJson = (run: Parameters<typeof runAbout>[0]): string | null => {
  const about = runAbout(run);
  return about.length === 0 ? null : JSON.stringify(about);
};

const upsertRun = (
  sql: SqlClient.SqlClient,
  state: ConversationState,
  id: RunId | null,
  rev: number,
) => {
  const run = id === null ? undefined : state.runs[id];
  if (run === undefined) return Effect.void;
  return sql`
    INSERT INTO engine_run (
      run_id, conversation_id, ordinal, seq, rev, trigger_json, joins, principal_json, state,
      maintenance, waiting_on, stop_asked_json, end_json, end_source, session_id,
      provider_turn_id, queued_at, admitted_at, started_at, ended_at, unresponsive_since, agent_json,
      about_json
    ) VALUES (
      ${run.id}, ${state.conversationId}, ${run.ordinal}, ${run.seq}, ${rev},
      ${JSON.stringify(run.trigger)}, ${run.joins}, ${JSON.stringify(run.principal)}, ${run.state},
      ${run.maintenance ? 1 : 0}, ${run.waitingOn}, ${json(run.stopAsked)}, ${json(run.end)},
      ${run.endSource}, ${run.sessionId}, ${run.providerTurnId}, ${run.queuedAt},
      ${run.admittedAt}, ${run.startedAt}, ${run.endedAt}, ${run.unresponsiveSince},
      ${json(run.agent)}, ${aboutJson(run)}
    )
    ON CONFLICT (run_id) DO UPDATE SET
      rev = excluded.rev, state = excluded.state, maintenance = excluded.maintenance,
      waiting_on = excluded.waiting_on,
      stop_asked_json = excluded.stop_asked_json, end_json = excluded.end_json,
      end_source = excluded.end_source, session_id = excluded.session_id,
      provider_turn_id = excluded.provider_turn_id, admitted_at = excluded.admitted_at,
      started_at = excluded.started_at, ended_at = excluded.ended_at,
      unresponsive_since = excluded.unresponsive_since, agent_json = excluded.agent_json,
      about_json = excluded.about_json
  `.pipe(Effect.andThen(dropSentRun(sql, run.id)), Effect.asVoid);
};

/** Writes what one of a conversation's events changes in its projections. */
export const projectConversation = (event: KnownEngineEvent, state: ConversationState) =>
  Effect.gen(function* () {
    return yield* projectWith(yield* SqlClient.SqlClient, event, state);
  });

const projectWith = (
  sql: SqlClient.SqlClient,
  event: KnownEngineEvent,
  state: ConversationState,
) => {
  const c = event.conversationId;
  const projectMessageRun = (
    item: Extract<KnownEngineEvent, { _tag: "ItemOpened" | "ItemUpdated" | "ItemClosed" }>,
  ) =>
    item.body.kind === "person" && messageAbout(item.body) !== undefined
      ? upsertRun(sql, state, item.runId, item.seq)
      : Effect.void;
  switch (event._tag) {
    case "RunQueued":
      return Effect.andThen(
        upsertRun(sql, state, event.runId, event.seq),
        upsertRun(sql, state, event.joins, event.seq),
      );
    case "RunEnded":
      // One stopped before its message was sent leaves the run it would have gone on with as it was.
      return Effect.andThen(
        upsertRun(sql, state, event.runId, event.seq),
        event.end.kind === "stopped" && state.runs[event.runId]?.turn === null
          ? upsertRun(sql, state, state.runs[event.runId]?.joins ?? null, event.seq)
          : Effect.void,
      );
    case "RunAdmitted":
    case "RunSending":
    case "RunWaiting":
    case "RunResumed":
    case "RunStopAsked":
    case "RunNotContinued":
    case "RunRequeued":
    case "RunTakenUp":
    case "RunNamedDraft":
    case "RunUnresponsive":
    case "RunResponsive":
      return upsertRun(sql, state, event.runId, event.seq);
    case "RunDrew":
      // The run's record goes out again with what it drew.
      return Effect.andThen(
        tallyDrew(sql, c, event.runId, state.runs[event.runId]?.drew ?? []),
        upsertRun(sql, state, event.runId, event.seq),
      );
    case "RunStarted":
      // A turn a run started in is that run's alone: the run it was filed under gives it up.
      return Effect.andThen(
        event.providerTurnId === null
          ? Effect.void
          : sql`DELETE FROM engine_filed_turn WHERE provider_turn_id = ${event.providerTurnId}`.pipe(
              Effect.asVoid,
            ),
        upsertRun(sql, state, event.runId, event.seq),
      );
    case "TaskTakeReleased":
      return releaseTaskTake(sql, event);
    case "TurnFiled":
      // Each item's row names its run; the driver's id for the turn finds the run it is filed under.
      return event.providerTurnId === null
        ? Effect.void
        : sql`
        INSERT INTO engine_filed_turn (provider_turn_id, run_id)
        VALUES (${event.providerTurnId}, ${event.runId})
        ON CONFLICT (provider_turn_id) DO UPDATE SET run_id = excluded.run_id
      `.pipe(Effect.asVoid);
    case "TaskTakeHeld":
      // Reserved before the step was committed, in this same transaction.
      return Effect.void;
    case "ItemOpened":
      return tallyItem(sql, c, event.runId, event.itemId, () => ({
        item_id: event.itemId,
        kind: event.body.kind,
        state: "open",
        by_json: JSON.stringify(event.by),
        body_json: JSON.stringify(event.body),
        opened_seq: event.seq,
      })).pipe(
        Effect.andThen(projectMessageRun(event)),
        Effect.andThen(
          sql`
        INSERT INTO engine_item (
          item_id, conversation_id, run_id, kind, state, by_json, body_json, opened_seq, rev, at
        ) VALUES (
          ${event.itemId}, ${c}, ${event.runId}, ${event.body.kind}, 'open',
          ${JSON.stringify(event.by)}, ${JSON.stringify(event.body)}, ${event.seq}, ${event.seq},
          ${event.at}
        )
      `,
        ),
        Effect.asVoid,
      );
    case "ItemUpdated":
    case "ItemClosed":
      return tallyItem(sql, c, event.runId, event.itemId, (before) =>
        before === undefined
          ? undefined
          : {
              ...before,
              kind: event.body.kind,
              state: event._tag === "ItemClosed" ? "closed" : before.state,
              body_json: JSON.stringify(event.body),
            },
      ).pipe(
        Effect.andThen(
          event._tag === "ItemClosed"
            ? sql`
                UPDATE engine_item SET kind = ${event.body.kind},
                  body_json = ${JSON.stringify(event.body)}, state = 'closed',
                  closed_seq = ${event.seq}, rev = ${event.seq}
                WHERE item_id = ${event.itemId}
              `
            : sql`
                UPDATE engine_item SET kind = ${event.body.kind},
                  body_json = ${JSON.stringify(event.body)}, rev = ${event.seq}
                WHERE item_id = ${event.itemId}
              `,
        ),
        Effect.andThen(projectMessageRun(event)),
        Effect.asVoid,
      );
    case "RequestOpened":
      return sql`
        INSERT INTO engine_request (
          request_id, conversation_id, run_id, seq, rev, at, kind, ask_json, answerable, state,
          principal_json
        ) VALUES (
          ${event.requestId}, ${c}, ${event.runId}, ${event.seq}, ${event.seq}, ${event.at},
          ${event.ask.kind}, ${JSON.stringify(event.ask)}, ${event.answerable ? 1 : 0}, 'open',
          ${JSON.stringify(event.principal)}
        )
      `.pipe(Effect.andThen(dropSentRun(sql, event.runId)), Effect.asVoid);
    case "RequestAnswered":
      return sql`
        UPDATE engine_request SET state = 'answered', rev = ${event.seq},
          answer_json = ${JSON.stringify({
            by: event.by,
            at: event.at,
            summary: event.summary,
            ended: event.ended,
            // The run whose message carries it: where the asking run's work goes on (`goesOnIn`).
            ...(event.bySend === undefined ? {} : { bySend: event.bySend }),
            ...(event.call === undefined ? {} : { call: event.call }),
            ...(event.answers === undefined ? {} : { answers: event.answers }),
            ...(event.attachmentsByQuestionId === undefined
              ? {}
              : { attachmentsByQuestionId: event.attachmentsByQuestionId }),
            ...(event.taskId === undefined ? {} : { taskId: event.taskId }),
            ...(event.taskIds === undefined ? {} : { taskIds: event.taskIds }),
            ...(event.url === undefined ? {} : { url: event.url }),
          })}
        WHERE request_id = ${event.requestId}
      `.pipe(Effect.andThen(dropSentRunOfRequest(sql, event.requestId)), Effect.asVoid);
    case "VaultRestartFailed":
      if (event.notRestarted === undefined) return Effect.void;
      return sql`
        UPDATE engine_request SET rev = ${event.seq},
          answer_json = json_set(
            CASE WHEN json_type(answer_json, '$.ended') IS NULL THEN answer_json
              ELSE json_set(answer_json, '$.ended.notRestarted', ${event.notRestarted}) END,
            '$.summary', json_extract(answer_json, '$.summary') || ${`; ${event.notRestarted} didn't restart`})
        WHERE request_id = ${event.requestId} AND state = 'answered'
      `.pipe(Effect.andThen(dropSentRunOfRequest(sql, event.requestId)), Effect.asVoid);
    case "RequestReopened":
      return sql`
        UPDATE engine_request SET state = 'open', answerable = 1, answer_json = NULL,
          rev = ${event.seq}
        WHERE request_id = ${event.requestId}
      `.pipe(Effect.andThen(dropSentRunOfRequest(sql, event.requestId)), Effect.asVoid);
    case "RequestClosed":
      return sql`
        UPDATE engine_request SET state = ${event.state}, answerable = 0, rev = ${event.seq}
        WHERE request_id = ${event.requestId} AND state IN ('open', 'answered')
      `.pipe(Effect.andThen(dropSentRunOfRequest(sql, event.requestId)), Effect.asVoid);
    case "SessionOpened":
      return sql`
        INSERT INTO engine_session (
          session_id, conversation_id, driver, model, native_ref, capabilities_json, state,
          rotated_from, opened_at
        ) VALUES (
          ${event.sessionId}, ${c}, ${event.driver}, ${event.model}, ${event.nativeRef},
          ${JSON.stringify(event.capabilities)}, 'open', ${event.rotatedFrom}, ${event.at}
        )
        ON CONFLICT (session_id) DO UPDATE SET state = 'open', closed_at = NULL, close_reason = NULL
      `.pipe(Effect.asVoid);
    case "SessionClosed":
      return sql`
        UPDATE engine_session SET state = 'closed', closed_at = ${event.at},
          close_reason = ${event.reason}
        WHERE session_id = ${event.sessionId}
      `.pipe(Effect.asVoid);
    case "HistoryImportStarted":
    case "HistoryBatchImported":
    case "HistoryImportEnded":
    case "RunImported":
    case "ItemImported":
    case "RequestImported":
    case "AgentAssigned":
    case "BriefGiven":
    case "SessionClosing":
    case "SessionToolsReplaced":
    case "SessionRotated":
    case "ModelSwitched":
    case "RuntimeModeSet":
    case "UsagePauseLifted":
    case "QueueHeld":
    case "ReportsTaken":
    case "ReportDue":
    // What it shows is told of each run (`RunDrew`).
    case "HelperDrew":
    case "HelpersTold":
    case "ConversationArchived":
    case "ConversationUnarchived":
    case "MateAnswerHeard":
    case "LeaseBound":
    case "LeaseUnbound":
    case "LeaseReleaseSettled":
    case "EffectRequested":
    case "EffectOutcomeRecorded":
    case "WakeArmed":
    case "WakeFired":
    case "WakeCancelled":
      // The store writes these for every owner kind.
      return Effect.void;
  }
};
