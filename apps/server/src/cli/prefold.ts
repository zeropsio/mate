/**
 * `mate prefold`: a staged build folds this Mate's records into snapshots of its own state shape
 * while the running build serves, so its boot folds only what was written since (`engine/store/prefold`).
 * zcp runs it from the staged install after its smoke test, under nice. It never creates a
 * database, and it prints one JSON line: what it folded, or why it skipped.
 *
 * @module cli/prefold
 */
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import { Command } from "effect/cli";

import * as ServerConfig from "../config.ts";
import { conversationDomain } from "../engine/conversationDomain.ts";
import { prefold } from "../engine/store/prefold.ts";
import { resolveBaseDir } from "../os-jank.ts";
import * as NodeSqliteClient from "../persistence/NodeSqliteClient.ts";
import { crewDomain } from "../zerops/crew/engine/CrewOwner.ts";
import { workDomain } from "../zerops/work/WorkOwner.ts";
import { baseDirFlag } from "./config.ts";

/** Every owner kind a build can run; the conversation last, since it takes every id no other claims. */
const domains = [workDomain, crewDomain, conversationDomain];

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
        return yield* Console.log(
          JSON.stringify({ skipped: `no database at ${dbPath}`, owners: [] }),
        );
      }
      const started = Date.now();
      const report = yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        // The running server writes the same file: wait out its short transactions.
        yield* sql`PRAGMA busy_timeout = 5000`;
        return yield* prefold(domains);
      }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: dbPath })));
      yield* Console.log(JSON.stringify({ ...report, ms: Date.now() - started }));
    }),
  ),
);
