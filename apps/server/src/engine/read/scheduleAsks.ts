/**
 * The schedules a conversation proposes on cards that its person neither made nor set aside, as the
 * record says it. Whether one was made since is HQ's to say.
 *
 * @module engine/read/scheduleAsks
 */
import type { ConversationId, MateAttentionSchedule } from "@t3tools/contracts";
import {
  SCHEDULE_NOT_NOW,
  scheduleAsksIn,
  type ScheduleAsksRead,
  withPersonsWords,
  withScheduleAsks,
} from "@t3tools/shared/scheduleAsks";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** One proposal, by its card's key. */
export type ScheduleProposal = Omit<MateAttentionSchedule, "threadId" | "id"> & {
  readonly key: string;
};

/** What one message of the record says of the conversation's schedules. */
type Said = { readonly seq: number } & (
  | { readonly asks: ReadonlyArray<ScheduleProposal> }
  | { readonly words: string }
);

/** A conversation's proposals, and the messages that say them as read up to a place in its record. */
export interface ScheduleProposals {
  /** Those the person did not set aside, the oldest first. */
  readonly open: ReadonlyArray<ScheduleProposal>;
  /** By message: one that changes later takes the place of its earlier reading. */
  readonly said: ReadonlyMap<string, Said>;
  readonly upTo: number;
}

export const NO_PROPOSALS: ScheduleProposals = { open: [], said: new Map(), upTo: 0 };

/**
 * `held` brought to now by what `conversation`'s record gained since it: never the whole again. A
 * Not now that went back to its person, or moved into a later message, says nothing, as on the card.
 */
export const readScheduleAsks = (conversation: ConversationId, held: ScheduleProposals) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // The place first: a message committed between the two reads is read again, never missed.
    const [head] = yield* sql<{ readonly head_seq: number }>`
      SELECT head_seq FROM engine_conversation WHERE conversation_id = ${conversation}
    `;
    // A long message's body holds its beginning alone, its detail the whole.
    const rows = yield* sql<{
      readonly item_id: string;
      readonly seq: number;
      readonly at: number;
      readonly kind: "person" | "note";
      readonly text: string | null;
      readonly gone: number | null;
    }>`
      SELECT i.item_id, i.opened_seq AS seq, i.at, i.kind,
        COALESCE(d.body, json_extract(i.body_json, '$.text')) AS text,
        i.kind = 'person' AND (
          json_extract(i.body_json, '$.takenBack') IS NOT NULL
          OR (json_extract(i.body_json, '$.movedTo') IS NOT NULL
            AND json_extract(i.body_json, '$.delivery.state') <> 'steered')
          OR (json_extract(i.body_json, '$.delivery.state') = 'refused' AND (
            json_extract(i.body_json, '$.back') IS NOT NULL OR EXISTS (
              SELECT 1 FROM engine_run own JOIN engine_run turn ON turn.run_id =
                CASE json_extract(own.end_json, '$.kind')
                  WHEN 'folded' THEN json_extract(own.end_json, '$.into') ELSE own.run_id END
              WHERE own.run_id = i.run_id AND turn.state = 'ended' AND turn.started_at IS NULL
                AND json_extract(turn.end_json, '$.kind') IN ('failed', 'stopped'))))
        ) AS gone
      FROM engine_item i INDEXED BY engine_item_by_rev
      LEFT JOIN engine_item_detail d ON d.item_id = i.item_id
      WHERE i.conversation_id = ${conversation} AND i.rev > ${held.upTo}
        AND i.kind IN ('note', 'person')
        AND ((i.kind = 'note' AND i.state = 'closed' AND json_extract(i.by_json, '$.kind') = 'mate'
            AND instr(COALESCE(d.body, i.body_json), 'schedule-ask') > 0)
          OR (i.kind = 'person' AND instr(i.body_json, ${SCHEDULE_NOT_NOW}) > 0))
    `;
    const upTo = head?.head_seq ?? held.upTo;
    if (rows.length === 0) return { ...held, upTo } satisfies ScheduleProposals;
    const said = new Map(held.said);
    for (const { item_id: id, seq, at, kind, text, gone } of rows) {
      if (text === null || gone === 1) said.delete(id);
      else if (kind === "person") said.set(id, { seq, words: text });
      else {
        const since = DateTime.formatIso(DateTime.makeUnsafe(at));
        said.set(id, {
          seq,
          asks: scheduleAsksIn(text).map(({ key, name, rule, timeZone }) => ({
            key,
            name,
            rule: { ...rule, ...(timeZone === undefined ? {} : { timeZone }) },
            since,
          })),
        });
      }
    }
    let read: ScheduleAsksRead<ScheduleProposal> = { open: [], setAside: [] };
    for (const each of [...said.values()].toSorted((left, right) => left.seq - right.seq))
      read =
        "asks" in each ? withScheduleAsks(read, each.asks) : withPersonsWords(read, each.words);
    return { open: read.open, said, upTo } satisfies ScheduleProposals;
  });
