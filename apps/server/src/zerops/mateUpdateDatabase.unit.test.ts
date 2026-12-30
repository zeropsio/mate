// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ENGINE_MIGRATIONS_TABLE, KNOWN_ENGINE_MIGRATION_ID } from "../engine/store/migrations.ts";
import { engineDatabase } from "../engine/testing/fixtures.ts";
import { makeRecords } from "../engine/wire/records.ts";
import { beginLoaderAttempt } from "../update/UpdateCandidate.ts";
import { databaseStep, prepareDatabaseForMigrations } from "./mateUpdateDatabase.ts";

const known = { main: 66, engine: 14 };
const candidate = true;

// witness: apps/server/src/zerops/mateUpdateDatabase.ts | const own = snapshotKey(known); → const own = snapshotKey(applied);
it("RH28: A server meeting a database newer than itself restores the snapshot its own migration tuple names, or leaves it to the newer-state refusal; only a candidate snapshots a database it is about to migrate, at the database's tuple, replacing every other snapshot unless one from before a chain it already migrated is kept; any boot that is not a candidate and restores nothing drops every snapshot left; breaks: a rolled-back Mate refuses to start, or a restore brings back a stale or another version's shape", () => {
  expect(
    databaseStep({
      applied: { main: 67, engine: 14 },
      known,
      snapshots: ["66-14"],
      candidate: false,
    }),
  ).toEqual({ kind: "restore", from: "66-14" });
  expect(
    databaseStep({ applied: { main: 66, engine: 15 }, known, snapshots: ["60-12"], candidate }),
  ).toEqual({ kind: "none" });
  expect(
    databaseStep({ applied: { main: 65, engine: 14 }, known, snapshots: ["65-14"], candidate }),
  ).toEqual({ kind: "snapshot", at: "65-14", drop: [] });
  expect(
    databaseStep({ applied: { main: 65, engine: 14 }, known, snapshots: [], candidate: false }),
  ).toEqual({ kind: "none" });
  // A retry after the main chain migrated: the snapshot from before it stays the one kept.
  expect(
    databaseStep({ applied: { main: 66, engine: 13 }, known, snapshots: ["65-13"], candidate }),
  ).toEqual({ kind: "none" });
  expect(
    databaseStep({ applied: { main: 65, engine: 14 }, known, snapshots: ["66-15"], candidate }),
  ).toEqual({ kind: "snapshot", at: "65-14", drop: ["66-15"] });
  expect(databaseStep({ applied: known, known, snapshots: ["65-14"], candidate })).toEqual({
    kind: "none",
  });
  // A candidate that stopped before migrating left its snapshot: the next plain boot drops it.
  expect(databaseStep({ applied: known, known, snapshots: ["65-14"], candidate: false })).toEqual({
    kind: "drop",
    keys: ["65-14"],
  });
});

const loader = (abandoned: string | undefined) => ({ attempt: "8.ab12cd34.a", abandoned });

// witness: apps/server/src/zerops/mateUpdateDatabase.ts |     return loader.abandoned !== undefined && input.snapshots.includes(mine) →     return input.snapshots.length > 0
it("RH-ATTEMPT: under the loader a server meeting a newer database restores only the snapshot the abandoned attempt took of its own tuple, and refuses to start without one; a candidate's snapshot names its attempt, a retry takes over the snapshot from before a chain it already migrated, and one of the same tuple from another attempt is taken again; breaks: an older or another attempt's snapshot comes back over rows written since, or a newer database opens under a server that cannot read it", () => {
  const newer = { main: 67, engine: 14 };
  expect(
    databaseStep({
      applied: newer,
      known,
      snapshots: ["66-14~7.ab12cd34.b"],
      candidate: false,
      loader: loader("7.ab12cd34.b"),
    }),
  ).toEqual({ kind: "restore", from: "66-14~7.ab12cd34.b" });
  expect(
    databaseStep({
      applied: newer,
      known,
      snapshots: ["66-14~6.ab12cd34.a", "66-14"],
      candidate: false,
      loader: loader("7.ab12cd34.b"),
    }).kind,
  ).toBe("refuse");
  expect(
    databaseStep({
      applied: newer,
      known,
      snapshots: ["66-14~7.ab12cd34.b"],
      candidate: false,
      loader: loader(undefined),
    }).kind,
  ).toBe("refuse");
  expect(
    databaseStep({
      applied: { main: 65, engine: 14 },
      known,
      snapshots: ["65-14~7.ab12cd34.b"],
      candidate,
      loader: loader(undefined),
    }),
  ).toEqual({ kind: "snapshot", at: "65-14~8.ab12cd34.a", drop: ["65-14~7.ab12cd34.b"] });
  expect(
    databaseStep({
      applied: { main: 66, engine: 13 },
      known,
      snapshots: ["65-13~7.ab12cd34.b"],
      candidate,
      loader: loader(undefined),
    }),
  ).toEqual({ kind: "adopt", from: "65-13~7.ab12cd34.b", to: "65-13~8.ab12cd34.a" });
  expect(
    databaseStep({
      applied: { main: 66, engine: 13 },
      known,
      snapshots: ["65-13~8.ab12cd34.a"],
      candidate,
      loader: loader(undefined),
    }),
  ).toEqual({ kind: "none" });
});

// witness: apps/server/src/zerops/mateUpdateDatabase.ts | if (isUnfinished(name)) yield* fs.remove(path.join(directory, name), { force: true }); → if (isUnfinished(name)) continue;
it.effect(
  "RH-UNFINISHEDCOPY: Every start removes the snapshot copies an earlier attempt was killed in the middle of, SQLite's journal beside them too, and keeps the finished snapshot; breaks: a killed attempt's copy fills the disk until the next migration has no room for its own",
  () =>
    Effect.gen(function* () {
      const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-snapshots-"));
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => NodeFS.rmSync(root, { recursive: true, force: true })),
      );
      const dbPath = NodePath.join(root, "state.sqlite");
      const db = new NodeSqlite.DatabaseSync(dbPath);
      db.exec("CREATE TABLE main_chain (migration_id INTEGER); INSERT INTO main_chain VALUES (67)");
      db.close();
      for (const name of [
        "state.sqlite.snapshot-65-0~7.ab12cd34.b.tmp",
        "state.sqlite.snapshot-65-0~7.ab12cd34.b.tmp-journal",
        "state.sqlite.snapshot-60-0",
        "other.tmp",
      ])
        NodeFS.writeFileSync(NodePath.join(root, name), "bytes");
      // Newer than the server and without its own snapshot: this start drops no finished one.
      yield* prepareDatabaseForMigrations(
        dbPath,
        { main: 66, engine: 0 },
        { main: "main_chain", engine: "engine_chain" },
      );
      expect(NodeFS.readdirSync(root).sort()).toEqual([
        "other.tmp",
        "state.sqlite",
        "state.sqlite.snapshot-60-0",
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const engineFile = Effect.gen(function* () {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "mate-engine-"));
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => NodeFS.rmSync(root, { recursive: true, force: true })),
  );
  return NodePath.join(root, "state.sqlite");
});

// witness: apps/server/src/zerops/mateUpdateDatabase.ts | yield* fs.rename(snapshotFile(step.from), dbPath); → yield* fs.remove(snapshotFile(step.from));
it.effect(
  "RH-STORE-RESTORE: An abandoned update restores the engine origin and its work together",
  () =>
    Effect.gen(function* () {
      const file = yield* engineFile;
      const tables = { main: "main_chain", engine: ENGINE_MIGRATIONS_TABLE };
      const engine = KNOWN_ENGINE_MIGRATION_ID;
      const origin = yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`CREATE TABLE main_chain (migration_id INTEGER)`;
        yield* sql`INSERT INTO main_chain VALUES (1)`;
        yield* sql`INSERT INTO engine_work_message VALUES ('ask', '{}')`;
        return yield* (yield* makeRecords).origin;
      }).pipe(Effect.provide(engineDatabase(file)));
      const statePath = file + ".json";
      const attempt = { id: "7.ab12cd34.b", slot: "b", watchdogFd: undefined, statePath };
      yield* Effect.addFinalizer(() => Effect.sync(() => beginLoaderAttempt(undefined)));
      beginLoaderAttempt({ ...attempt, kind: "candidate" });
      yield* prepareDatabaseForMigrations(file, { main: 2, engine }, tables);
      const db = new NodeSqlite.DatabaseSync(file);
      db.exec(
        "INSERT INTO main_chain VALUES (2); DELETE FROM engine_work_message; DELETE FROM engine_origin",
      );
      db.close();
      NodeFS.writeFileSync(
        statePath,
        JSON.stringify({
          schema: 1,
          phase: "starting",
          zcpGeneration: 1,
          policy: "auto",
          enabled: true,
          abandoned: { attempt: attempt.id },
        }),
      );
      beginLoaderAttempt({ ...attempt, id: "8.ab12cd34.a", slot: "a", kind: "committed" });
      yield* prepareDatabaseForMigrations(file, { main: 1, engine }, tables);
      yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        expect(yield* (yield* makeRecords).origin).toBe(origin);
        expect(yield* sql`SELECT message_id FROM engine_work_message`).toEqual([
          { message_id: "ask" },
        ]);
      }).pipe(Effect.provide(engineDatabase(file)));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/store/Migrations/0007_EngineWire.ts | lower(hex(randomblob(8))) → '0000000000000000'
it.effect(
  "RH-STORE-FRESH: Each fresh migrated file has its own origin before its first message",
  () =>
    Effect.gen(function* () {
      const fresh = Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        expect(yield* sql`SELECT message_id FROM engine_work_message`).toEqual([]);
        const origin = yield* (yield* makeRecords).origin;
        expect(origin).toMatch(/^[a-f0-9]{16}$/u);
        return origin;
      });
      const first = yield* fresh.pipe(Effect.provide(engineDatabase(yield* engineFile)));
      const second = yield* fresh.pipe(Effect.provide(engineDatabase(yield* engineFile)));
      expect(second).not.toBe(first);
    }),
);
