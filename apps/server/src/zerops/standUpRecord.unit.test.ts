import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as SqlClient from "effect/sql/SqlClient";
import { ZeropsUserId } from "@t3tools/contracts";

import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import { standUpRecord } from "./ZeropsSetup.ts";

// witness: apps/server/src/zerops/ZeropsSetup.ts | `.pipe(Effect.map((inserted) => inserted.length === 1)), → `.pipe(Effect.map((inserted) => inserted.length === 1), Effect.catch(() => Effect.succeed(false))),
it.effect(
  "RH-CLAIMUNWRITTEN: A stand-up claim whose write fails fails, and a record that cannot be read fails, never read as already claimed or as no stand-up; breaks: a Mate whose database write failed shows its stand-up as pending as if another had claimed it",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { recordOf, claim } = standUpRecord(sql, "project-1");
      const row = {
        threadId: "thread-1",
        commandId: "command-1",
        userId: ZeropsUserId.make("user-1"),
        source: "server:claimed",
        startedAt: "2026-12-11T12:00:00Z",
      };
      expect(Exit.isFailure(yield* Effect.exit(claim(row)))).toBe(true);
      expect(Exit.isFailure(yield* Effect.exit(recordOf))).toBe(true);
      yield* sql`CREATE TABLE zerops_stand_ups (project_id TEXT PRIMARY KEY, thread_id TEXT, command_id TEXT, user_id TEXT, source TEXT, started_at TEXT)`;
      expect(yield* recordOf).toBeUndefined();
      expect(yield* claim(row)).toBe(true);
      expect(yield* claim({ ...row, commandId: "command-2" })).toBe(false);
      expect(yield* recordOf).toEqual(row);
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
