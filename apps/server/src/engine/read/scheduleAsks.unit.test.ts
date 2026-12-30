import { assert, it } from "@effect/vitest";
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { engineDatabase } from "../testing/fixtures.ts";
import { NO_PROPOSALS, readScheduleAsks, type ScheduleProposals } from "./scheduleAsks.ts";

const conversation = ConversationId.make("main");

const said = (
  seq: number,
  kind: "note" | "person",
  text: string,
  { id = seq, body = {}, whole }: { id?: number; body?: object; whole?: string } = {},
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO engine_conversation (conversation_id, head_seq, updated_at)
      VALUES (${conversation}, ${seq}, 1) ON CONFLICT DO UPDATE SET head_seq = ${seq}
    `;
    yield* sql`
      INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
        opened_seq, rev, at)
      VALUES (${`i-${id}`}, ${conversation}, 'r', ${kind}, 'closed',
        ${JSON.stringify({ kind: kind === "note" ? "mate" : "person" })},
        ${JSON.stringify({ kind, text, ...body })}, ${id}, ${seq}, ${id * 1000})
      ON CONFLICT DO UPDATE SET body_json = excluded.body_json, rev = excluded.rev
    `;
    if (whole !== undefined)
      yield* sql`INSERT INTO engine_item_detail (item_id, body) VALUES (${`i-${id}`}, ${whole})`;
  });

const names = ({ open }: ScheduleProposals) => open.map(({ name }) => name);

const asks = (name: string, at = "9:00") =>
  `Here it is.\n\n\`\`\`schedule-ask\n${JSON.stringify({ title: name, name, brief: "Do it.", every: "week", day: "monday", at })}\n\`\`\`\n`;

// witness: apps/server/src/engine/read/scheduleAsks.ts | AND i.rev > ${held.upTo} → AND i.rev > 0
it.effect(
  "RS-SCHEDULEASKS: A conversation's proposed schedules are read by name, rule and time, one stays open while the person writes of anything else and goes at their Not now, and a reader that names its place reads only what came after it; breaks: Needs you keeps a schedule the person refused, or loses one at the next message",
  () =>
    Effect.gen(function* () {
      yield* said(1, "note", asks("Check the orders"));
      yield* said(2, "note", asks("Tidy up"));
      const first = yield* readScheduleAsks(conversation, NO_PROPOSALS);
      assert.deepStrictEqual(
        first.open.map(({ key: _key, ...ask }) => ask),
        ["Check the orders", "Tidy up"].map((name, index) => ({
          name,
          rule: { every: "week" as const, day: 1, at: "09:00" },
          since: `1970-01-01T00:00:0${index + 1}.000Z`,
        })),
      );
      yield* said(3, "person", "What does the first one do?");
      yield* said(4, "person", "Not now: no schedule for “Tidy up”.\nMaybe later.");
      // Held as if the first was never read: a reader at its place does not see that one again.
      const later = yield* readScheduleAsks(conversation, {
        ...first,
        said: new Map([...first.said].slice(1)),
      });
      assert.deepStrictEqual([later.open, later.upTo], [[], 4]);
      yield* said(5, "note", asks("Tidy up"));
      assert.deepStrictEqual((yield* readScheduleAsks(conversation, later)).open, []);
      yield* said(6, "note", asks("Back up"));
      const last = yield* readScheduleAsks(conversation, NO_PROPOSALS);
      assert.deepStrictEqual(names(last), ["Check the orders", "Back up"]);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: packages/shared/src/scheduleAsks.ts | asks.some((ask) => ask.key === held.key) → asks.some((ask) => ask.name === held.name)
it.effect(
  "RS-SCHEDULEPAIR: Two different schedules proposed under one name both wait, the same card shown again stands once, and a Not now to that name sets both aside; breaks: the later card hides the earlier one from Needs you, though making one never makes the other",
  () =>
    Effect.gen(function* () {
      yield* said(1, "note", asks("Tidy up", "9:00"));
      yield* said(2, "note", asks("Tidy up", "17:00"));
      yield* said(3, "note", asks("Tidy up", "17:00"));
      const both = yield* readScheduleAsks(conversation, NO_PROPOSALS);
      assert.deepStrictEqual(
        both.open.map(({ rule }) => rule.at),
        ["09:00", "17:00"],
      );
      yield* said(4, "person", "Not now: no schedule for “Tidy up”.");
      assert.deepStrictEqual((yield* readScheduleAsks(conversation, both)).open, []);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/scheduleAsks.ts | if (text === null || gone === 1) said.delete(id); → if (text === null) said.delete(id);
it.effect(
  "RS-SCHEDULETAKENBACK: A Not now its person took back, one that moved into a later message and one refused before its run began no longer set the schedule aside, also where the reader counted them before; breaks: the card asks again and Needs you says nothing",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const notNow = "Not now: no schedule for “Tidy up”.";
      yield* said(1, "note", asks("Tidy up"));
      yield* said(2, "person", notNow, { body: { delivery: { state: "queued" } } });
      const aside = yield* readScheduleAsks(conversation, NO_PROPOSALS);
      assert.deepStrictEqual(names(aside), []);
      yield* sql`
        INSERT INTO engine_run (run_id, conversation_id, ordinal, seq, rev, trigger_json,
          principal_json, state, maintenance, end_json, queued_at)
        VALUES ('r', ${conversation}, 1, 1, 1, '{}', '{}', 'ended', 0, '{"kind":"failed"}', 1)
      `;
      for (const [index, body] of [
        { delivery: { state: "delivered" }, takenBack: true },
        { delivery: { state: "unknown" }, movedTo: "i-9" },
        { delivery: { state: "refused" } },
      ].entries()) {
        yield* said(3 + index, "person", notNow, { id: 2, body });
        assert.deepStrictEqual(names(yield* readScheduleAsks(conversation, aside)), ["Tidy up"]);
      }
      // Refused by a run that worked: its words stand in the conversation.
      yield* sql`UPDATE engine_run SET started_at = 1`;
      assert.deepStrictEqual(names(yield* readScheduleAsks(conversation, aside)), []);
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/scheduleAsks.ts | json_extract(i.body_json, '$.back') IS NOT NULL OR EXISTS ( → EXISTS (
it.effect(
  "RS-SCHEDULERETURN: A refused or stopped Not now in the agent's own turn reopens the proposal immediately; breaks: Needs you hides it until the composer takes the words back",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const notNow = "Not now: no schedule for “Tidy up”.";
      yield* said(1, "note", asks("Tidy up"));
      yield* said(2, "person", notNow, {
        body: { delivery: { state: "queued", at: null, inTurn: true } },
      });
      yield* sql`
        INSERT INTO engine_run (run_id, conversation_id, ordinal, seq, rev, trigger_json,
          principal_json, state, maintenance, queued_at, started_at)
        VALUES ('r', ${conversation}, 1, 1, 1, '{}', '{}', 'running', 0, 1, 2)
      `;
      const aside = yield* readScheduleAsks(conversation, NO_PROPOSALS);
      assert.deepStrictEqual(names(aside), []);
      for (const [index, back] of [
        { why: "refused", by: null, at: 3 },
        { why: "stopped", by: { kind: "person", subject: "other" }, at: 4 },
      ].entries()) {
        if (back.by !== null)
          yield* sql`UPDATE engine_run SET state = 'ended', end_json = '{"kind":"stopped"}'`;
        yield* said(3 + index, "person", notNow, {
          id: 2,
          body: { delivery: { state: "refused", at: back.at }, back },
        });
        assert.deepStrictEqual(names(yield* readScheduleAsks(conversation, aside)), ["Tidy up"]);
      }
    }).pipe(Effect.provide(engineDatabase())),
);

// witness: apps/server/src/engine/read/scheduleAsks.ts | COALESCE(d.body, json_extract(i.body_json, '$.text')) AS text → json_extract(i.body_json, '$.text') AS text
it.effect(
  "RS-SCHEDULEWHOLE: A schedule at the end of a message longer than its record's body is read, and one shown inside a longer fence is none; breaks: a card waits in the conversation and no row says so, or a row leads to no card",
  () =>
    Effect.gen(function* () {
      yield* said(1, "note", "Long.", { whole: `Long.\n${asks("Back up")}` });
      yield* said(2, "note", `\`\`\`\`md\n${asks("Shown")}\`\`\`\`\n`);
      assert.deepStrictEqual(names(yield* readScheduleAsks(conversation, NO_PROPOSALS)), [
        "Back up",
      ]);
    }).pipe(Effect.provide(engineDatabase())),
);
