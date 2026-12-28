/**
 * What the person wrote into a run in their own words: their messages that reached the agent, and the
 * answers they gave to what it asked them. Never what a page, a card or the voice of a call wrote for
 * them, nor what another Mate, a task or a crewmate said. A message that carries lines of something
 * else (a terminal, a table, a design, a review) is left out whole: nothing marks for sure where their
 * own words end in it.
 *
 * @module engine/read/saidInRun
 */
import type { ConversationId, Item, RunId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type { ItemRow } from "../store/Items.ts";
import { itemsOfRows } from "../wire/records.ts";

export interface SaidInRun {
  readonly text: string;
  /** When they said it, for a message moved to a later run too. */
  readonly at: number;
}

const CARRIES = /<(?:\w+_context|review_comment)\b/u;

const saidIn = (item: Item, firstAt: number | undefined): ReadonlyArray<SaidInRun> => {
  if (item.kind !== "person" || item.movedTo !== undefined || item.takenBack === true) return [];
  const { delivery, from } = item;
  if (delivery.state !== "delivered" && delivery.state !== "steered") return [];
  const theirs =
    from.kind === "person" ||
    // The message that carries an answer holds the question's words too: the answer is read below.
    (from.kind === "aimed" && from.panel !== true && from.call !== true);
  if (!theirs) return [];
  if (CARRIES.test(item.text)) return [];
  return [{ text: item.text, at: Math.min(item.first?.at ?? item.at, firstAt ?? item.at) }];
};

interface AnsweredRow {
  readonly ask_json: string;
  readonly answer_json: string;
}
const answersIn = ({ ask_json, answer_json }: AnsweredRow): ReadonlyArray<SaidInRun> => {
  const { questions = [] } = JSON.parse(ask_json) as {
    readonly questions?: ReadonlyArray<{ readonly id: string }>;
  };
  const { answers = {}, at } = JSON.parse(answer_json) as {
    readonly answers?: Readonly<Record<string, unknown>>;
    readonly at: number;
  };
  return questions.flatMap(({ id }) => {
    const answer = answers[id];
    const text = (Array.isArray(answer) ? answer : [answer])
      .filter((one) => typeof one === "string")
      .join(", ");
    return text === "" ? [] : [{ text, at }];
  });
};

/** In the order they said it. */
export const saidInRun = (conversationId: ConversationId, run: RunId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const items = yield* sql<ItemRow>`
      SELECT * FROM engine_item WHERE run_id = ${run} AND kind = 'person' ORDER BY opened_seq
    `;
    // A message moved behind the turn it came into is a copy: they said it when its first one came.
    const moved = yield* sql<{ readonly copy: string; readonly at: number }>`
      WITH RECURSIVE before(copy, item_id, at) AS (
        SELECT item_id, item_id, at FROM engine_item WHERE run_id = ${run} AND kind = 'person'
        UNION
        SELECT before.copy, item.item_id, item.at FROM engine_item item
        JOIN before ON json_extract(item.body_json, '$.movedTo') = before.item_id
        WHERE item.conversation_id = ${conversationId} AND item.kind = 'person'
      )
      SELECT copy, min(at) AS at FROM before GROUP BY copy
    `;
    const firstAt = new Map(moved.map(({ copy, at }) => [copy, at]));
    const answered = yield* sql<AnsweredRow>`
      SELECT ask_json, answer_json FROM engine_request
      WHERE conversation_id = ${conversationId} AND state = 'answered'
        AND (run_id = ${run} OR json_extract(answer_json, '$.bySend') = ${run})
        AND kind = 'question' AND json_extract(answer_json, '$.by.kind') = 'person'
        AND json_extract(answer_json, '$.call') IS NULL
      ORDER BY seq
    `;
    return [
      ...(yield* itemsOfRows(items)).flatMap((item) => saidIn(item, firstAt.get(item.id))),
      ...answered.flatMap(answersIn),
    ].toSorted((a, b) => a.at - b.at);
  });
