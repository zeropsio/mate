/**
 * `mate prefold`: a staged build folds this Mate's records into snapshots of its own state shape
 * while the running build serves, so its boot folds only what was written since (`engine/store/prefold`, `prefoldMate`).
 * zcp runs it from the staged install after its smoke test, under nice. It never creates a
 * database, and it prints one JSON line: what it folded, or why it skipped.
 *
 * @module cli/prefold
 */
import * as Clock from "effect/Clock";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import { Command } from "effect/cli";

import * as ServerConfig from "../config.ts";
import * as EngineStores from "../engine/stores.ts";
import { resolveBaseDir } from "../os-jank.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import { prefoldMate } from "../zerops/zeropsFeedsLayer.ts";
import { baseDirFlag } from "./config.ts";

const printReport = (report: unknown) =>
  Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(report).pipe(
    Effect.flatMap(Console.log),
  );

export const prefoldCommand = Command.make("prefold", { baseDir: baseDirFlag }).pipe(
  Command.withDescription(
    "Fold this Mate's records into snapshots of this build's state shape, beside the running build.",
  ),
  Command.withHandler(
    Effect.fn("cli.prefold")(function* (flags) {
      const fs = yield* FileSystem.FileSystem;
      const baseDir = yield* resolveBaseDir(Option.getOrUndefined(flags.baseDir));
      const { dbPath } = yield* ServerConfig.deriveServerPaths(baseDir, undefined);
      if (!(yield* fs.exists(dbPath))) {
        return yield* printReport({ skipped: `no database at ${dbPath}`, owners: [] });
      }
      const started = yield* Clock.currentTimeMillis;
      const report = yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        // The running server writes the same file: wait out its short transactions.
        yield* sql`PRAGMA busy_timeout = 5000`;
        return yield* prefoldMate;
      }).pipe(
        Effect.provide(
          EngineStores.onMigrated.pipe(
            Layer.provideMerge(EngineStores.ownerProjections([])),
            Layer.provideMerge(NodeSqliteClient.layer({ filename: dbPath })),
          ),
        ),
      );
      const ms = (yield* Clock.currentTimeMillis) - started;
      yield* printReport({ ...report, ms });
    }),
  ),
);
