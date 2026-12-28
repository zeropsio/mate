/** What was said, asked and done in a conversation (`engine_item`), as the engine's readers ask it; the windows' items are `WindowItems`, one item whole is `ItemContents`. */
import type { ConversationId, RunId } from "@t3tools/contracts";
import { SCHEDULE_NOT_NOW } from "@t3tools/shared/scheduleAsks";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import type { SqlError } from "effect/sql/SqlError";

import type { MessageFind } from "../read/messageRuns.ts";

/** An item as every reader of whole items reads it. */
export interface ItemRow {
  readonly item_id: string;
  readonly conversation_id: string;
  readonly run_id: string | null;
  readonly kind: string;
  readonly by_json: string;
  readonly body_json: string;
  readonly opened_seq: number;
  readonly rev: number;
  readonly at: number;
}

/** The tool a Mate messages another Mate with (zcp's). */
export const MATE_MESSAGE_TOOL = "zerops_message_mate";
/** The newest items read: more than any brief that fits holds. */
const ITEMS_READ = 800;
/** A writer's last touch is among a run's newest calls: older ones place no hand. */
const DRAWING_ITEMS_MOST = 400;
/** How many of a conversation's latest calls are searched for the one that wrote a file. */
const CALLS_SEARCHED = 400;
/** How much later than the file was written its call may stand in the record. */
const CALL_LATE_MS = 2_000;

interface FoundRow {
  readonly found: number;
}

interface BodyRow {
  readonly body_json: string;
}

export interface ViewItemFilter {
  readonly kind: string;
  readonly open?: boolean;
  readonly by?: string;
  /** Leave out a person's message steered into a running run. */
  readonly opening?: true;
  /** Leave out a message a page sent for the person. */
  readonly typed?: true;
  /** Leave out another Mate's message: never the person's words. */
  readonly fromPerson?: true;
  /**
   * Leave out a message its person took back while it waited: its run ended stopped before
   * any agent had it, which leaves its delivery refused, and its words went back to them.
   */
  readonly kept?: true;
}

interface ViewItemRow {
  readonly body_json: string;
  readonly at: number;
  readonly run_id: string | null;
  /** Its place in the conversation: a message sent again keeps its first one (`first`). */
  readonly place: number;
  readonly opened_seq: number;
}

export interface MessageRow {
  readonly body_json: string;
  readonly at: number;
}

interface OpenWorkRow {
  readonly body_json: string;
  readonly run_id: string | null;
  readonly by_kind: string | null;
  readonly helper_id: string | null;
  readonly at: number;
}

interface DrawnRow {
  readonly item_id: string;
  readonly send_id: string | null;
}

export interface NoteRow {
  readonly item_id: string;
  readonly body_json: string;
}

interface CommentMessageRow {
  readonly item_id: string;
  readonly run_id: string;
  readonly reply_to: string | null;
}

interface FirstMessageRow {
  readonly copy: string;
  readonly at: number;
}

interface ScheduleChangeRow {
  readonly item_id: string;
  readonly seq: number;
  readonly at: number;
  readonly kind: "person" | "note";
  readonly text: string | null;
  readonly gone: number | null;
}

interface SendResultRow {
  readonly at: number;
  readonly result: string | null;
}

export interface Written {
  /** The design's folder name. */
  readonly design: string;
  readonly file: string;
  /** When the file was last written, epoch ms. */
  readonly at: number;
}

interface HelperRow {
  readonly helper: string | null;
}

type Rows<A> = Effect.Effect<ReadonlyArray<A>, SqlError>;

export class Items extends Context.Service<
  Items,
  {
    readonly sentOrProposedMessage: (conversationId: string, messageId: string) => Rows<FoundRow>;
    readonly briefBodies: (conversation: ConversationId) => Rows<BodyRow>;
    readonly recentForView: (
      conversationId: ConversationId,
      where: ViewItemFilter,
      limit: number,
    ) => Rows<ViewItemRow>;
    readonly mateMessage: (state: { readonly lastMateItem: string }) => Rows<MessageRow>;
    readonly openWork: (conversationId: ConversationId) => Rows<OpenWorkRow>;
    readonly latestTaskBrief: (conversationId: ConversationId, taskId: string) => Rows<BodyRow>;
    readonly drawingItems: (conversationId: ConversationId) => Rows<ItemRow>;
    readonly lastDrawn: (conversationId: ConversationId) => Rows<DrawnRow>;
    readonly lastMessageNote: (find: MessageFind, carriers: ReadonlyArray<string>) => Rows<NoteRow>;
    readonly commentMessage: (find: MessageFind) => Rows<CommentMessageRow>;
    readonly lastReplyNote: (run: { readonly run_id: string }) => Rows<NoteRow>;
    readonly lastFollowUpNote: (find: MessageFind, runId: string) => Rows<NoteRow>;
    readonly personMessages: (run: RunId) => Rows<ItemRow>;
    readonly firstMessageTimes: (
      conversationId: ConversationId,
      run: RunId,
    ) => Rows<FirstMessageRow>;
    readonly scheduleChanges: (
      conversation: ConversationId,
      held: { readonly upTo: number },
    ) => Rows<ScheduleChangeRow>;
    readonly sendCardResults: (conversation: ConversationId, after: number) => Rows<SendResultRow>;
    readonly drawingHelpers: (conversationId: string, written: Written) => Rows<HelperRow>;
  }
>()("t3/engine/store/Items") {}

export const layer = Layer.effect(
  Items,
  Effect.map(SqlClient.SqlClient, (sql) =>
    Items.of({
      sentOrProposedMessage: (conversation_id, messageId) => sql<FoundRow>`
        SELECT 1 AS found FROM engine_item
        WHERE conversation_id = ${conversation_id} AND kind = 'call'
          AND json_extract(body_json, '$.result.toolName') = ${MATE_MESSAGE_TOOL}
          AND CASE WHEN json_valid(json_extract(body_json, '$.result.resultText'))
            THEN COALESCE(
              json_extract(json_extract(body_json, '$.result.resultText'), '$.message.id'),
              json_extract(json_extract(body_json, '$.result.resultText'), '$.proposal.id'))
            END = ${messageId}
        LIMIT 1
      `,
      briefBodies: (conversation) => sql<BodyRow>`
      SELECT body_json FROM engine_item
      WHERE conversation_id = ${conversation} AND kind IN ('person', 'note', 'call')
      ORDER BY opened_seq DESC LIMIT ${ITEMS_READ}
    `,
      recentForView: (conversationId, where, limit) => sql<ViewItemRow>`
        SELECT body_json, run_id, opened_seq, coalesce(json_extract(body_json, '$.first.at'), at) AS at,
          coalesce(json_extract(body_json, '$.first.seq'), opened_seq) AS place
        FROM engine_item
        WHERE conversation_id = ${conversationId} AND kind = ${where.kind}
          ${where.open === undefined ? sql`` : sql`AND state = ${where.open ? "open" : "closed"}`}
          ${where.by === undefined ? sql`` : sql`AND json_extract(by_json, '$.kind') = ${where.by}`}
          ${where.opening === undefined ? sql`` : sql`AND json_extract(body_json, '$.delivery.state') IS NOT 'steered'`}
          ${where.typed === undefined ? sql`` : sql`AND json_extract(body_json, '$.from.panel') IS NULL AND json_extract(body_json, '$.from.kind') IS NOT 'task-message'`}
          ${where.fromPerson === undefined ? sql`` : sql`AND json_extract(body_json, '$.from.kind') IS NOT 'mate'`}
          ${where.kept === undefined ? sql`` : sql`AND NOT (json_extract(body_json, '$.delivery.state') = 'refused' AND EXISTS (SELECT 1 FROM engine_run r WHERE r.run_id = engine_item.run_id AND json_extract(r.end_json, '$.kind') = 'stopped'))`}
        ORDER BY opened_seq DESC LIMIT ${limit}
      `,
      mateMessage: (state) => sql<MessageRow>`
              SELECT body_json, at FROM engine_item WHERE item_id = ${state.lastMateItem}
            `,
      openWork: (conversationId) => sql<OpenWorkRow>`
      SELECT body_json, run_id, json_extract(by_json, '$.kind') AS by_kind,
        json_extract(by_json, '$.helperId') AS helper_id, at FROM engine_item
      WHERE conversation_id = ${conversationId} AND kind = 'work' AND state = 'open'
      ORDER BY opened_seq
    `,
      latestTaskBrief: (conversationId, taskId) => sql<BodyRow>`
      SELECT body_json FROM engine_item
      WHERE conversation_id = ${conversationId} AND kind = 'person'
        AND json_extract(body_json, '$.from.kind') = 'task'
        AND json_extract(body_json, '$.from.taskId') = ${taskId}
        AND json_extract(body_json, '$.from.source') IS NOT NULL
      ORDER BY opened_seq DESC LIMIT 1
    `,
      // Each part goes by an index of its own (`engine_run_not_ended`, `engine_item_by_state`,
      // `engine_item_by_run`): what is read grows with the runs at work, never with the conversation.
      drawingItems: (conversationId) => sql<ItemRow>`
      SELECT * FROM engine_item
      WHERE run_id IN (
          SELECT run_id FROM engine_run
          WHERE conversation_id = ${conversationId} AND state != 'ended'
          UNION
          SELECT run_id FROM engine_item
          WHERE conversation_id = ${conversationId} AND kind = 'work' AND state = 'open'
            AND json_extract(body_json, '$.workKind') = 'helper'
            AND json_extract(body_json, '$.status') IN ('running', 'waiting')
        )
        AND kind IN ('call', 'work', 'person')
      ORDER BY opened_seq DESC LIMIT ${DRAWING_ITEMS_MOST}
    `,
      lastDrawn: (conversationId) => sql<DrawnRow>`
      SELECT item_id,
        CASE WHEN kind = 'person' THEN json_extract(body_json, '$.sendId') END AS send_id
      FROM engine_item
      WHERE conversation_id = ${conversationId} AND kind IN ('person', 'note')
      ORDER BY opened_seq DESC LIMIT 1
    `,
      lastMessageNote: (find, carriers) => sql<NoteRow>`
      SELECT item.item_id, item.body_json FROM engine_item AS item
      JOIN engine_run AS run ON run.run_id = item.run_id
      WHERE item.conversation_id = ${find.conversationId} AND item.kind = 'note'
        AND item.state = 'closed' AND json_extract(item.by_json, '$.kind') = 'mate'
        AND ((json_extract(run.principal_json, '$.kind') = 'mate'
          AND json_extract(run.principal_json, '$.messageId') = ${find.messageId}
          AND NOT (json_extract(run.trigger_json, '$.kind') = 'wake'
            AND json_extract(run.trigger_json, '$.cause') = 'self'))
          ${carriers.length === 0 ? sql`` : sql`OR ${sql.in("run.run_id", carriers)}`})
      ORDER BY item.opened_seq DESC LIMIT 1
    `,
      commentMessage: (find) => sql<CommentMessageRow>`
      SELECT item.item_id, item.run_id, json_extract(item.body_json, '$.from.replyTo') AS reply_to
      FROM engine_item AS item
      JOIN engine_run AS run ON run.run_id = item.run_id
      WHERE item.conversation_id = ${find.conversationId} AND item.kind = 'person'
        AND json_extract(item.body_json, '$.from.kind') IN ('task-message', 'mate')
        AND json_extract(item.body_json, '$.from.message.id') = ${find.messageId}
      ORDER BY run.ordinal DESC LIMIT 1
    `,
      lastReplyNote: (run) => sql<NoteRow>`
      SELECT item_id, body_json FROM engine_item
      WHERE run_id = ${run.run_id} AND kind = 'note' AND state = 'closed'
        AND json_extract(by_json, '$.kind') = 'mate'
      ORDER BY opened_seq DESC LIMIT 1
    `,
      lastFollowUpNote: (find, run_id) => sql<NoteRow>`
          SELECT item_id, body_json FROM engine_item
          WHERE conversation_id = ${find.conversationId} AND run_id = ${run_id}
            AND kind = 'note' AND state = 'closed' AND json_extract(by_json, '$.kind') = 'mate'
          ORDER BY opened_seq DESC LIMIT 1
        `,
      personMessages: (run) => sql<ItemRow>`
      SELECT * FROM engine_item WHERE run_id = ${run} AND kind = 'person' ORDER BY opened_seq
    `,
      // A message moved behind the turn it came into is a copy: they said it when its first one came.
      firstMessageTimes: (conversationId, run) => sql<FirstMessageRow>`
      WITH RECURSIVE before(copy, item_id, at) AS (
        SELECT item_id, item_id, at FROM engine_item WHERE run_id = ${run} AND kind = 'person'
        UNION
        SELECT before.copy, item.item_id, item.at FROM engine_item item
        JOIN before ON json_extract(item.body_json, '$.movedTo') = before.item_id
        WHERE item.conversation_id = ${conversationId} AND item.kind = 'person'
      )
      SELECT copy, min(at) AS at FROM before GROUP BY copy
    `,
      // A long message's body holds its beginning alone, its detail the whole.
      scheduleChanges: (conversation, held) => sql<ScheduleChangeRow>`
      SELECT i.item_id, i.opened_seq AS seq, i.at, i.kind,
        COALESCE(d.body, json_extract(i.body_json, '$.text')) AS text,
        i.kind = 'person' AND (
          json_extract(i.body_json, '$.takenBack') IS NOT NULL
          OR (json_extract(i.body_json, '$.movedTo') IS NOT NULL
            AND json_extract(i.body_json, '$.delivery.state') <> 'steered')
          OR (json_extract(i.body_json, '$.delivery.state') = 'refused' AND EXISTS (
            SELECT 1 FROM engine_run own JOIN engine_run turn ON turn.run_id =
              CASE json_extract(own.end_json, '$.kind')
                WHEN 'folded' THEN json_extract(own.end_json, '$.into') ELSE own.run_id END
            WHERE own.run_id = i.run_id AND turn.state = 'ended' AND turn.started_at IS NULL
              AND json_extract(turn.end_json, '$.kind') IN ('failed', 'stopped')))
        ) AS gone
      FROM engine_item i INDEXED BY engine_item_by_rev
      LEFT JOIN engine_item_detail d ON d.item_id = i.item_id
      WHERE i.conversation_id = ${conversation} AND i.rev > ${held.upTo}
        AND i.kind IN ('note', 'person')
        AND ((i.kind = 'note' AND i.state = 'closed' AND json_extract(i.by_json, '$.kind') = 'mate'
            AND instr(COALESCE(d.body, i.body_json), 'schedule-ask') > 0)
          OR (i.kind = 'person' AND instr(i.body_json, ${SCHEDULE_NOT_NOW}) > 0))
    `,
      sendCardResults: (conversation, after) => sql<SendResultRow>`
      SELECT at, json_extract(body_json, '$.result.resultText') AS result
      FROM engine_item INDEXED BY engine_item_by_rev
      WHERE conversation_id = ${conversation} AND rev > ${after} AND kind = 'call'
        AND instr(body_json, ${MATE_MESSAGE_TOOL}) > 0
        AND json_extract(body_json, '$.result.toolName') = ${MATE_MESSAGE_TOOL}
      ORDER BY opened_seq
    `,
      drawingHelpers: (conversationId, { design, file, at }) => sql<HelperRow>`
      WITH RECURSIVE wrote (helper) AS (
        SELECT * FROM (
          SELECT json_extract(by_json, '$.helperId') FROM (
            SELECT by_json, body_json, at, opened_seq FROM engine_item
            WHERE conversation_id = ${conversationId} AND kind = 'call'
            ORDER BY opened_seq DESC LIMIT ${CALLS_SEARCHED}
          )
          WHERE at <= ${at + CALL_LATE_MS}
            AND json_extract(body_json, '$.step') NOT IN ('read', 'search', 'look')
            AND instr(body_json, ${design}) > 0 AND instr(body_json, ${file}) > 0
          ORDER BY opened_seq DESC LIMIT 1
        )
        UNION
        SELECT json_extract(work.by_json, '$.helperId') FROM wrote, engine_item AS work
        WHERE work.conversation_id = ${conversationId} AND work.kind = 'work'
          AND json_extract(work.body_json, '$.work') = wrote.helper
          AND json_extract(work.by_json, '$.helperId') IS NOT NULL
      )
      SELECT helper FROM wrote
    `,
    }),
  ),
);
