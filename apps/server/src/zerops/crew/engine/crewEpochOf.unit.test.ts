import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as Events from "../../../engine/store/Events.ts";
import * as NodeSqliteClient from "../../../persistence/NodeSqliteClient.ts";
import { crewEpochOf, crewEpochReader } from "./CrewEngineLayer.ts";

const database = Events.layer.pipe(
  Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
);

// witness: apps/server/src/zerops/crew/engine/CrewEngineLayer.ts | eventStore.crewEpoch(ownerId).pipe(Effect.map((rows) => rows[0]?.at ?? 0)); → eventStore.crewEpoch(ownerId).pipe(Effect.map((rows) => rows[0]?.at ?? 0), Effect.orElseSucceed(() => 0));
it.effect(
  "CD-EPOCHUNREAD: A crew's epoch is the time its log's first event was written, and a log that cannot be read gives no epoch at all, never 0; breaks: a crew read after a failed read ranks every newer frame below the one a client holds, and its view stops moving",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const eventStore = yield* Events.Events;
      const unread = yield* Effect.exit(crewEpochOf(eventStore, "crew-main"));
      expect(Exit.isFailure(unread)).toBe(true);
      yield* sql`CREATE TABLE engine_event (conversation_id TEXT, seq INTEGER, at INTEGER)`;
      yield* sql`INSERT INTO engine_event VALUES ('crew-main', 1, 1700000000000), ('crew-main', 2, 1700000005000)`;
      expect(yield* crewEpochOf(eventStore, "crew-main")).toBe(1700000000000);
    }).pipe(Effect.provide(database)),
);

// witness: apps/server/src/zerops/crew/engine/CrewEngineLayer.ts |         if (epoch !== 0) return epoch; →         return epoch;
it.effect(
  "CD-EPOCHBORN: A crew born while its Mate runs carries its log's first event time as its epoch once that event is written, not the 0 it was read as before; breaks: a crew created under a removed crew's id ranks below the removed crew's record and a client never shows it",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`CREATE TABLE engine_event (conversation_id TEXT, seq INTEGER, at INTEGER)`;
      const eventStore = yield* Events.Events;
      const epochOf = yield* crewEpochReader(eventStore, "crew-main");
      expect(yield* epochOf(0)).toBe(0);
      yield* sql`INSERT INTO engine_event VALUES ('crew-main', 1, 1700000000000)`;
      expect(yield* epochOf(1)).toBe(1700000000000);
      yield* sql`DELETE FROM engine_event`;
      expect(yield* epochOf(2)).toBe(1700000000000);
    }).pipe(Effect.provide(database)),
);
