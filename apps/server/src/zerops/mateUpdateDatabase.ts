/**
 * The Mate server's database across an update (zcp `docs/mate-contract.md`, The updater seam): before a migration it keeps a
 * snapshot of the database, named by the tuple of each migration chain's highest applied id, so an
 * older server that meets the migrated database (a candidate rolled back) restores the snapshot its
 * own tuple names instead of refusing to start. zcp never touches the database; this is the
 * server's own.
 *
 * Only a candidate (UpdateCandidate) takes one: no commit would drop another's. At most one is
 * kept: a new one replaces the others, and zcp's commit (its cancel to a candidate) drops it, so a
 * committed migration is never undone by a later restore. A candidate's retry after one chain
 * migrated keeps the snapshot from before it. A snapshot belongs only to a candidate zcp has not
 * committed, so any other boot that restores nothing drops every snapshot left: a candidate that
 * stopped before migrating leaves none for a later retry or restore to mistake for its own. Every
 * boot first removes the unfinished copies of a server that was killed while it wrote one.
 *
 * Under the release loader (rev 7 C3) a snapshot also names the attempt that took it, and a server
 * meeting a newer database restores only the snapshot of the attempt C2 `abandoned.attempt`
 * names; without one it refuses to start with exit 3, a judge failure, never a restore by age.
 *
 * @module zerops/mateUpdateDatabase
 */
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { isUpdateCandidate, loaderAttempt } from "../update/UpdateCandidate.ts";
import { readLoaderStateFile } from "./loaderState.ts";

/** C2's `abandoned.attempt`; none when no state is read. */
const abandonedAttempt = (statePath: string | undefined): string | undefined => {
  if (statePath === undefined) return undefined;
  const read = readLoaderStateFile(statePath);
  return read.kind === "read" ? read.state.abandoned?.attempt : undefined;
};

/** Each migration chain's highest applied id: the main chain's and the engine's. */
export interface MigrationTuple {
  readonly main: number;
  readonly engine: number;
}

export type DatabaseStep =
  | { readonly kind: "none" }
  | { readonly kind: "restore"; readonly from: string }
  | { readonly kind: "snapshot"; readonly at: string; readonly drop: ReadonlyArray<string> }
  | { readonly kind: "drop"; readonly keys: ReadonlyArray<string> }
  | { readonly kind: "adopt"; readonly from: string; readonly to: string }
  | { readonly kind: "refuse"; readonly why: string };

const SNAPSHOT_INFIX = ".snapshot-";

export const snapshotKey = (tuple: MigrationTuple): string => `${tuple.main}-${tuple.engine}`;

/** Under the release loader a snapshot also names the attempt that took it: `<main>-<engine>~<attempt>`. */
const ATTEMPT_MARK = "~";

const tupleOf = (key: string): MigrationTuple | undefined => {
  const [main, engine] = key.split(ATTEMPT_MARK)[0]!.split("-").map(Number);
  return Number.isInteger(main) && Number.isInteger(engine)
    ? { main: main!, engine: engine! }
    : undefined;
};

/**
 * What a server does to its database before it migrates. A database newer than this server in any
 * chain restores the snapshot of this server's own tuple, or is left for the migrations' refusal.
 * A candidate behind it snapshots it at its tuple first, replacing every other snapshot, unless a
 * snapshot from before a chain it already migrated is kept. Any other server migrates without one
 * and drops every snapshot left; a candidate at its own tuple keeps its own.
 */
export function databaseStep(input: {
  readonly applied: MigrationTuple | undefined;
  readonly known: MigrationTuple;
  readonly snapshots: ReadonlyArray<string>;
  readonly candidate: boolean;
  /**
   * The release loader runs this server (C3): `attempt` is its own, `abandoned` the attempt C2's
   * `abandoned.attempt` names. Its snapshots are bound to the attempt that took them.
   */
  readonly loader?: { readonly attempt: string; readonly abandoned: string | undefined };
}): DatabaseStep {
  const { applied, known, loader } = input;
  if (applied === undefined || (applied.main === 0 && applied.engine === 0))
    return { kind: "none" };
  if (applied.main > known.main || applied.engine > known.engine) {
    if (loader === undefined) {
      const own = snapshotKey(known);
      return input.snapshots.includes(own) ? { kind: "restore", from: own } : { kind: "none" };
    }
    // Only the abandoned attempt's own snapshot of this server's tuple restores; never one by age.
    const mine = `${snapshotKey(known)}${ATTEMPT_MARK}${loader.abandoned ?? ""}`;
    return loader.abandoned !== undefined && input.snapshots.includes(mine)
      ? { kind: "restore", from: mine }
      : {
          kind: "refuse",
          why: `database ${snapshotKey(applied)} is newer than this server's ${snapshotKey(known)} and no snapshot of the abandoned attempt ${loader.abandoned ?? "(none)"} is kept`,
        };
  }
  if (input.candidate && (applied.main < known.main || applied.engine < known.engine)) {
    const bare = snapshotKey(applied);
    const at = loader === undefined ? bare : `${bare}${ATTEMPT_MARK}${loader.attempt}`;
    // A snapshot of the same tuple from another attempt is stale: the old server wrote since.
    const before = input.snapshots.find((key) => {
      const tuple = tupleOf(key);
      return (
        tuple !== undefined &&
        key.split(ATTEMPT_MARK)[0] !== bare &&
        tuple.main <= applied.main &&
        tuple.engine <= applied.engine
      );
    });
    if (before !== undefined) {
      // Nothing ran between: a retry under the loader takes the kept snapshot over, so its own
      // abandon restores it.
      const to = `${before.split(ATTEMPT_MARK)[0]}${ATTEMPT_MARK}${loader?.attempt ?? ""}`;
      return loader === undefined || before === to
        ? { kind: "none" }
        : { kind: "adopt", from: before, to };
    }
    return { kind: "snapshot", at, drop: input.snapshots.filter((key) => key !== at) };
  }
  return !input.candidate && input.snapshots.length > 0
    ? { kind: "drop", keys: input.snapshots }
    : { kind: "none" };
}

interface RawDatabase {
  readonly get: (sql: string) => Record<string, unknown> | undefined;
  readonly exec: (sql: string) => void;
  readonly close: () => void;
}

/** One plain connection, closed before the server's own client opens the file. */
const openRaw = (filename: string): Promise<RawDatabase> =>
  process.versions.bun !== undefined
    ? import("bun:sqlite" as string).then((module: { Database: new (f: string) => any }) => {
        const db = new module.Database(filename);
        return {
          get: (sql) => db.query(sql).get() ?? undefined,
          exec: (sql) => db.exec(sql),
          close: () => db.close(),
        };
      })
    : import("node:sqlite").then((module) => {
        const db = new module.DatabaseSync(filename);
        return {
          get: (sql) => db.prepare(sql).get() as Record<string, unknown> | undefined,
          exec: (sql) => db.exec(sql),
          close: () => db.close(),
        };
      });

const appliedId = (db: RawDatabase, table: string): number => {
  const exists = db.get(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = '${table}'`,
  );
  if (exists === undefined) return 0;
  const row = db.get(`SELECT MAX(migration_id) AS id FROM "${table}"`);
  return Number(row?.id ?? 0);
};

/** A snapshot being written: `VACUUM INTO`'s copy, and the journal SQLite keeps beside it. */
const UNFINISHED = ".tmp";
const isUnfinished = (name: string) =>
  name.endsWith(UNFINISHED) || name.endsWith(`${UNFINISHED}-journal`);

/** The names of the snapshot files beside `dbPath`, finished or not, and their common prefix. */
const snapshotFiles = Effect.fn("snapshotFiles")(function* (dbPath: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const prefix = path.basename(dbPath) + SNAPSHOT_INFIX;
  const names = yield* fs.readDirectory(path.dirname(dbPath));
  return { prefix, names: names.filter((name) => name.startsWith(prefix)) };
});

/** The snapshot keys kept beside `dbPath`. */
const listSnapshots = Effect.fn("listSnapshots")(function* (dbPath: string) {
  const { prefix, names } = yield* snapshotFiles(dbPath);
  return names.filter((name) => !isUnfinished(name)).map((name) => name.slice(prefix.length));
});

/** Removes the copies left by a server killed while it wrote its snapshot. */
const removeUnfinishedSnapshots = Effect.fn("removeUnfinishedSnapshots")(function* (
  dbPath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.dirname(dbPath);
  for (const name of (yield* snapshotFiles(dbPath)).names)
    if (isUnfinished(name)) yield* fs.remove(path.join(directory, name), { force: true });
});

/**
 * Brings the database file to what this server may open, before any connection of the server's
 * own: restores its own snapshot over a newer database, or snapshots one it is about to migrate.
 */
export const prepareDatabaseForMigrations = Effect.fn("prepareDatabaseForMigrations")(function* (
  dbPath: string,
  known: MigrationTuple,
  tables: { readonly main: string; readonly engine: string },
) {
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(dbPath))) return;
  yield* removeUnfinishedSnapshots(dbPath);
  const attempt = loaderAttempt();
  const db = yield* Effect.promise(() => openRaw(dbPath));
  const snapshotFile = (key: string) => `${dbPath}${SNAPSHOT_INFIX}${key}`;
  const step = yield* Effect.gen(function* () {
    const applied = { main: appliedId(db, tables.main), engine: appliedId(db, tables.engine) };
    const decided = databaseStep({
      applied,
      known,
      snapshots: yield* listSnapshots(dbPath),
      candidate: isUpdateCandidate(),
      ...(attempt === undefined
        ? {}
        : { loader: { attempt: attempt.id, abandoned: abandonedAttempt(attempt.statePath) } }),
    });
    if (decided.kind === "snapshot") {
      const temporary = `${snapshotFile(decided.at)}${UNFINISHED}`;
      // VACUUM INTO writes a consistent copy of the database, the WAL's commits included.
      db.exec(`VACUUM INTO '${temporary.replaceAll("'", "''")}'`);
      yield* fs.rename(temporary, snapshotFile(decided.at));
      for (const key of decided.drop) yield* fs.remove(snapshotFile(key), { force: true });
      yield* Effect.logInfo(`mate update: database snapshot ${decided.at} kept before migrating`);
    }
    if (decided.kind === "adopt") {
      yield* fs.rename(snapshotFile(decided.from), snapshotFile(decided.to));
      yield* Effect.logInfo(`mate update: database snapshot ${decided.from} kept as ${decided.to}`);
    }
    if (decided.kind === "drop") {
      for (const key of decided.keys) yield* fs.remove(snapshotFile(key), { force: true });
      yield* Effect.logInfo(
        `mate update: no candidate here; snapshots ${decided.keys.join(", ")} dropped`,
      );
    }
    // The file being replaced goes consistent without its WAL first, so a stop anywhere between
    // here and the rename leaves a whole newer database, restored again on the next start.
    if (decided.kind === "restore") db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    return decided;
  }).pipe(Effect.ensuring(Effect.sync(() => db.close())));
  if (step.kind === "refuse") {
    // A judge failure (C3): the loader reads exit 3 and never retries this version on this state.
    yield* Effect.logError(`mate update: refusing to start: ${step.why}`);
    return yield* Effect.sync(() => process.exit(3));
  }
  if (step.kind === "restore") {
    // The emptied WAL belongs to the file being replaced: it goes first, or SQLite would replay it
    // into the restored one.
    yield* fs.remove(`${dbPath}-wal`, { force: true });
    yield* fs.remove(`${dbPath}-shm`, { force: true });
    yield* fs.rename(snapshotFile(step.from), dbPath);
    yield* Effect.logWarning(
      `mate update: database newer than this server; its snapshot ${step.from} restored`,
    );
  }
});

/** zcp's commit of a candidate: its migration stands, so no snapshot of the shape before it stays. */
export const dropDatabaseSnapshots = Effect.fn("dropDatabaseSnapshots")(function* (dbPath: string) {
  const fs = yield* FileSystem.FileSystem;
  for (const key of yield* listSnapshots(dbPath))
    yield* fs.remove(`${dbPath}${SNAPSHOT_INFIX}${key}`, { force: true });
});
