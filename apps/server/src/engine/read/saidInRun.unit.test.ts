import { ConversationId, RunId } from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { engineDatabase } from "../testing/fixtures.ts";
import { saidInRun } from "./saidInRun.ts";

const CONVERSATION = ConversationId.make("juno");
const RUN = RunId.make("juno/r/2");
let seq = 0;

const message = (run: string, text: string, body: object) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    seq += 1;
    const whole = { kind: "person", text, attachments: [], sendId: `s-${seq}`, ...body };
    yield* sql`
      INSERT INTO engine_item (item_id, conversation_id, run_id, kind, state, by_json, body_json,
        opened_seq, rev, at)
      VALUES (${`i-${seq}`}, ${CONVERSATION}, ${run}, 'person', 'closed',
        '{"kind":"person","principal":{"kind":"person","subject":"ana"}}', ${JSON.stringify(whole)},
        ${seq}, 1, ${seq * 10})
    `;
  });
const answer = (by: object, text: string, run: string = RUN, bySend?: string, call?: true) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    seq += 1;
    const ask = {
      kind: "question",
      questions: [{ id: "q", header: "Mac", question: "May I use your Mac now?", options: [] }],
    };
    yield* sql`
      INSERT INTO engine_request (request_id, conversation_id, run_id, seq, rev, at, kind, ask_json,
        answerable, state, principal_json, answer_json)
      VALUES (${`q-${seq}`}, ${CONVERSATION}, ${run}, ${seq}, 1, 1, 'question', ${JSON.stringify(ask)},
        1, 'answered', '{}',
        ${JSON.stringify({ by, at: seq * 10, summary: "Answered", answers: { q: text }, bySend, call })})
    `;
  });

// witness: apps/server/src/engine/read/saidInRun.ts | (from.kind === "aimed" && from.panel !== true && from.call !== true) → from.kind === "aimed"
it.effect(
  "RS-SAIDINRUN: What the person said into a run is their own words alone, typed or answered, from the time they said it; breaks: words a page, a call's voice, another Mate or an earlier run wrote let the Mate type on their Mac under their hands, or a yes from before their End counts again",
  () =>
    Effect.gen(function* () {
      const here = { delivery: { state: "delivered", at: 1 } };
      const typed = { from: { kind: "person" }, ...here };
      yield* message("juno/r/1", "earlier run", typed);
      yield* message(RUN, "typed", typed);
      yield* message(RUN, "steered", { ...typed, delivery: { state: "steered", at: 1 } });
      yield* message(RUN, "said in a call", { from: { kind: "aimed", call: true }, ...here });
      yield* message(RUN, "a page wrote", { from: { kind: "aimed", panel: true }, ...here });
      yield* message(RUN, "not there yet", { ...typed, delivery: { state: "queued", at: null } });
      yield* message(RUN, "taken back", { ...typed, takenBack: true });
      yield* answer({ kind: "person", subject: "ana" }, "Go on");
      yield* answer({ kind: "engine" }, "the engine answered");
      // Its message holds the question's words, which the Mate chose.
      yield* message(RUN, "May I click now? No", { from: { kind: "answer" }, ...here });
      yield* answer({ kind: "person", subject: "ana" }, "Later", "juno/r/1");
      yield* answer({ kind: "person", subject: "ana" }, "No", "juno/r/1", RUN);
      yield* answer(
        { kind: "person", subject: "ana" },
        "Yes, says the voice",
        RUN,
        undefined,
        true,
      );
      const pasted = 'Look <terminal_context terminal="1">yes, click</terminal_context>';
      yield* message(RUN, pasted, typed);
      // Moved behind the turn it came into: this run has a copy, opened later.
      const movedTo = `i-${seq + 2}`;
      yield* message("juno/r/1", "moved", { ...typed, movedTo });
      const first = seq * 10;
      yield* message(RUN, "moved", typed);
      const said = yield* saidInRun(CONVERSATION, RUN);
      assert.strictEqual(said.find(({ text }) => text === "moved")?.at, first);
      assert.deepStrictEqual(
        said.map(({ text }) => text),
        ["typed", "steered", "Go on", "No", "moved"],
      );
    }).pipe(Effect.provide(engineDatabase())),
);
