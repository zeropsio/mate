import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { CommandId, runId, type TurnHandle } from "@t3tools/contracts";

import type { EventDraft } from "../domain/command.ts";
import { stampEvents } from "../domain/evolve.ts";
import { initialState } from "../domain/state.ts";
import { conversationProjection } from "../store/conversationProjections.ts";
import { conversation, engineDatabase } from "../testing/fixtures.ts";
import { turnRun } from "./turnRun.ts";

const principal = JSON.stringify({ kind: "person", subject: "ana" });
const trigger = JSON.stringify({ kind: "person", itemId: "p-1" });
const done = JSON.stringify({ kind: "completed" });

/** A run, live or ended, with the driver's id for its own turn when it has one. */
const run = (n: number, ended: boolean, providerTurnId: string | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO engine_run (run_id, conversation_id, ordinal, seq, rev, trigger_json,
        principal_json, state, maintenance, end_json, queued_at, provider_turn_id)
      VALUES (${runId(conversation, n)}, ${conversation}, ${n}, ${n * 10}, 1, ${trigger}, ${principal},
        ${ended ? "ended" : "running"}, 0, ${ended ? done : null}, ${n}, ${providerTurnId})
    `;
  });
const filed = (providerTurnId: string, n: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO engine_filed_turn (provider_turn_id, run_id) VALUES (${providerTurnId}, ${runId(conversation, n)})`;
  });
const found = (providerTurnId: string) =>
  Effect.map(turnRun(providerTurnId), (row) => row?.run_id ?? null);

/** The engine's projection of a turn filed under run `n`, or run `n` started in it. */
const projected = (draft: EventDraft) =>
  Effect.gen(function* () {
    const [event] = stampEvents(
      0,
      { commandId: CommandId.make("c"), conversationId: conversation },
      [draft],
      0,
    );
    const projection = conversationProjection(yield* SqlClient.SqlClient);
    yield* projection.project(event!, initialState(conversation));
  });
const fileTurn = (providerTurnId: string, n: number) =>
  projected({
    _tag: "TurnFiled",
    runId: runId(conversation, n),
    turn: providerTurnId as TurnHandle,
    providerTurnId,
    own: true,
  });
const startIn = (providerTurnId: string, n: number) =>
  projected({
    _tag: "RunStarted",
    runId: runId(conversation, n),
    providerTurnId,
    turn: providerTurnId as TurnHandle,
  });

// witness: apps/server/src/engine/store/conversationProjections.ts | : sql`DELETE FROM engine_filed_turn WHERE provider_turn_id = ${event.providerTurnId}`.pipe( → : Effect.void.pipe(
it.effect(
  "RS-TURNRUN: A provider turn's run is the one run that took it last: the run whose own turn it is, else the run it was filed under, and a message that went into a filed turn takes it from that run, also when both have ended and the run it was filed under came after; breaks: a lease or a card from the turn Bo's message ran in lands on the run whose finished work the turn took up",
  () =>
    Effect.gen(function* () {
      const r = (n: number) => runId(conversation, n) as string;
      yield* run(1, false, "x1");
      yield* run(2, true, null);
      yield* filed("x2", 2);
      // Task 9's message (run 4) went into the agent's own turn filed under run 5, which ran ahead.
      yield* run(4, true, "x3");
      yield* run(5, true, null);
      yield* fileTurn("x3", 5);
      yield* startIn("x3", 4);
      // A message that joined a running turn shares its driver's id with that turn's run.
      yield* run(6, true, "x4");
      yield* run(7, true, "x4");
      assert.deepStrictEqual(
        [
          yield* found("x1"),
          yield* found("x2"),
          yield* found("x3"),
          yield* found("x4"),
          yield* found("x9"),
        ],
        [r(1), r(2), r(4), r(7), null],
      );
    }).pipe(Effect.provide(engineDatabase())),
);
