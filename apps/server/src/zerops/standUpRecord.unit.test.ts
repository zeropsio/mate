import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import { ZeropsUserId } from "@t3tools/contracts";

import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import * as StandUps from "../persistence/StandUps.ts";
import { nobodyToSendAs, triedAgain, wentOut, type NewStandUp } from "./standUp/StandUp.ts";

const row: NewStandUp = {
  projectId: "project-1",
  threadId: "thread-1",
  commandId: "command-1",
  userId: ZeropsUserId.make("user-1"),
  state: "server:claimed",
  startedAt: "2026-12-11T12:00:00Z",
};
const store = StandUps.layer.pipe(
  Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
);
const createTable = Effect.flatMap(
  SqlClient.SqlClient,
  (sql) =>
    sql`CREATE TABLE zerops_stand_ups (project_id TEXT PRIMARY KEY, thread_id TEXT, command_id TEXT, user_id TEXT, source TEXT, started_at TEXT)`,
);
const refused = { _tag: "Failure", failure: { _tag: "SqlError" } };

// witness: apps/server/src/persistence/StandUps.ts | ON CONFLICT (project_id) DO NOTHING RETURNING project_id`.pipe(wrote) → ON CONFLICT (project_id) DO NOTHING RETURNING project_id`.pipe(wrote, Effect.catch(() => Effect.succeed(false)))
it.effect(
  "RH-CLAIMUNWRITTEN: A stand-up claim whose write fails fails, and a record that cannot be read fails, never read as already claimed or as no stand-up; breaks: a Mate whose database write failed shows its stand-up as pending as if another had claimed it",
  () =>
    Effect.gen(function* () {
      const standUps = yield* StandUps.StandUps;
      expect(yield* Effect.result(standUps.begin(row))).toMatchObject(refused);
      expect(yield* Effect.result(standUps.of("project-1"))).toMatchObject(refused);
      yield* createTable;
      expect(yield* standUps.of("project-1")).toEqual(Option.none());
      expect(yield* standUps.begin(row)).toBe(true);
      expect(yield* standUps.begin({ ...row, commandId: "command-2" })).toBe(false);
      expect(yield* standUps.of("project-1")).toEqual(Option.some(row));
    }).pipe(Effect.provide(store)),
);

// witness: apps/server/src/persistence/StandUps.ts | AND command_id = ${from.commandId} AND source = ${from.state} → AND source = ${from.state}
it.effect(
  "RH-STANDUPMOVED: A move of a stand-up decided on what it was before it changed writes nothing; breaks: a send that ended late settles the attempt its asker has started since",
  () =>
    Effect.gen(function* () {
      const standUps = yield* StandUps.StandUps;
      yield* createTable;
      yield* standUps.begin(row);
      const out = wentOut(row)!;
      expect(yield* standUps.apply(out)).toBe(true);
      expect(yield* standUps.apply(out)).toBe(false);
      expect(nobodyToSendAs(out.to)).toBeUndefined();
      const again = triedAgain(out.to, "command-2", "2026-12-11T12:05:00Z")!;
      expect(yield* standUps.apply(again)).toBe(true);
      expect(yield* standUps.apply(out)).toBe(false);
      expect(yield* standUps.of("project-1")).toEqual(Option.some(again.to));
    }).pipe(Effect.provide(store)),
);
