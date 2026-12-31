/**
 * Whose a design's file is that the Mate's agent wrote at a moment: the conversation whose copy it
 * was written in, where the designs know it; else each conversation with a run or a helper at work
 * then that a call of that run named the design in (a write in the design's folder by a hand, or by
 * an agent that never named it, is nobody's draw); with the helper of its agent whose call names
 * the file. Asked once a draw: the test of the run's calls grows with the run.
 *
 * @module engine/read/whoDrew
 */
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";
import { ConversationId } from "@t3tools/contracts";

/** How long after its run ended a helper's writes are still looked for. */
const HELPER_OUTLIVES_MS = 24 * 60 * 60_000;
/** How many of a conversation's latest calls are searched for the one that wrote a file. */
const CALLS_SEARCHED = 400;
/** How much later than the file was written its call may stand in the record. */
const CALL_LATE_MS = 2_000;

interface Written {
  /** The design's folder name. */
  readonly design: string;
  readonly file: string;
  /** When the file was last written, epoch ms. */
  readonly at: number;
  /** The conversation whose copy it was written in: its owner, by the copy's folder. */
  readonly conversation?: string | undefined;
}

/**
 * The helper whose call was the latest to name the design and the file, by its key: a helper's
 * helper draws for the one that started it. None where the agent wrote it itself, or no call says.
 */
const helperOf = (conversationId: string, { design, file, at }: Written) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const helpers = yield* sql<{ readonly helper: string | null }>`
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
    `;
    return helpers.at(-1)?.helper ?? undefined;
  });

export const whoDrew = (written: Written) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { at } = written;
    if (written.conversation !== undefined)
      return [
        {
          conversationId: ConversationId.make(written.conversation),
          helper: yield* helperOf(written.conversation, written),
        },
      ];
    // A call of the run named the design: its folder in a path, a `cd`, an `ls`, at any time of it.
    const named = `design/${written.design}`;
    const working = yield* sql<{ readonly conversation_id: string }>`
      SELECT DISTINCT run.conversation_id FROM engine_run AS run
      WHERE run.started_at IS NOT NULL AND run.started_at <= ${at}
        AND (run.ended_at IS NULL OR run.ended_at >= ${at})
        AND EXISTS (
          SELECT 1 FROM engine_item AS call
          WHERE call.run_id = run.run_id AND call.kind = 'call' AND instr(call.body_json, ${named}) > 0
        )
      UNION
      SELECT DISTINCT run.conversation_id FROM engine_run AS run
      JOIN engine_item AS work ON work.run_id = run.run_id AND work.kind = 'work'
      WHERE run.ended_at BETWEEN ${at - HELPER_OUTLIVES_MS} AND ${at} AND work.at <= ${at}
        AND json_extract(work.body_json, '$.workKind') = 'helper'
        AND COALESCE(json_extract(work.body_json, '$.endedAt'), ${at}) >= ${at}
        AND EXISTS (
          SELECT 1 FROM engine_item AS call
          WHERE call.run_id = run.run_id AND call.kind = 'call' AND instr(call.body_json, ${named}) > 0
        )
    `;
    return yield* Effect.forEach(working, ({ conversation_id }) =>
      Effect.map(helperOf(conversation_id, written), (helper) => ({
        conversationId: ConversationId.make(conversation_id),
        helper,
      })),
    );
  });
