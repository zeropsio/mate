/**
 * The schedules a conversation proposes on cards that its person neither made nor set aside, as the
 * record says it. Whether one was made since is HQ's to say.
 *
 * @module engine/read/scheduleAsks
 */
import {
  type ConversationId,
  MATE_ATTENTION_IDS_MAX,
  type MateAttentionSchedule,
} from "@t3tools/contracts";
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

/** A conversation's proposals, and the place in its record they were read up to. */
export interface ScheduleProposals extends ScheduleAsksRead<ScheduleProposal> {
  readonly upTo: number;
}

export const NO_PROPOSALS: ScheduleProposals = { open: [], setAside: [], upTo: 0 };

/** `held` brought to now by what `conversation`'s record gained since it: never the whole again. */
export const readScheduleAsks = (conversation: ConversationId, held: ScheduleProposals) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // The place first: a message committed between the two reads is read again, never missed.
    const [head] = yield* sql<{ readonly head_seq: number }>`
      SELECT head_seq FROM engine_conversation WHERE conversation_id = ${conversation}
    `;
    const rows = yield* sql<{
      readonly at: number;
      readonly kind: "person" | "note";
      readonly text: string | null;
    }>`
      SELECT at, kind, json_extract(body_json, '$.text') AS text
      FROM engine_item INDEXED BY engine_item_by_rev
      WHERE conversation_id = ${conversation} AND rev > ${held.upTo}
        AND ((kind = 'note' AND state = 'closed' AND json_extract(by_json, '$.kind') = 'mate'
            AND instr(body_json, 'schedule-ask') > 0)
          OR (kind = 'person' AND instr(body_json, ${SCHEDULE_NOT_NOW}) > 0))
      ORDER BY opened_seq
    `;
    let read: ScheduleAsksRead<ScheduleProposal> = held;
    for (const { at, kind, text } of rows) {
      if (text === null) continue;
      if (kind === "person") {
        read = withPersonsWords(read, text);
        continue;
      }
      const since = DateTime.formatIso(DateTime.makeUnsafe(at));
      read = withScheduleAsks(
        read,
        scheduleAsksIn(text).map(({ key, name, rule, timeZone }) => ({
          key,
          name,
          rule: { ...rule, ...(timeZone === undefined ? {} : { timeZone }) },
          since,
        })),
      );
    }
    return {
      open: read.open.slice(-MATE_ATTENTION_IDS_MAX),
      setAside: read.setAside,
      upTo: head?.head_seq ?? held.upTo,
    } satisfies ScheduleProposals;
  });
