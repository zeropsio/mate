import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { KNOWN_ENGINE_MIGRATION_ID } from "../engine/layer.ts";
import { KNOWN_MIGRATION_ID } from "../persistence/Migrations.ts";
import { openRaw } from "./mateUpdateDatabase.ts";
import {
  answerOf,
  applyDeferred,
  DEFERRED_FILE,
  deferredStep,
  FORMAT,
  isDue,
  PENDING_FILE,
  placePoint,
  retryAfter,
  strippedSettings,
  unanswered,
} from "./mateBackup.ts";

// witness: apps/server/src/zerops/mateBackup.ts | /usage: zcp mate <status/u.test(text) → /usage: zcp mate backup/u.test(text)
it("RH-BACKUPANSWER: zcp's answer is its last JSON line, after its own notices, and an older zcp's usage text is a zcp with no backup; breaks: a notice line read as the answer, or a Mate whose zcp keeps no backup holds its uploads for good after its first start", () => {
  expect(
    answerOf('[zcp] connected\n{"outcome":"unreachable"}\n{"outcome":"uploaded","point":"p2"}\n'),
  ).toEqual({ outcome: "uploaded", point: "p2" });
  expect(answerOf("Usage: zcp mate <status|update>\n")).toBeUndefined();
  expect(unanswered("2026/12/18 usage: zcp mate <status|update> [--json]\n").outcome).toBe(
    "unsupported",
  );
  expect(unanswered("dial tcp: i/o timeout\n")).toEqual({
    outcome: "unreachable",
    error: "dial tcp: i/o timeout",
  });
});

// witness: apps/server/src/zerops/mateBackup.ts | const SECRET_KEY = /password|secret|token|apikey|managementkey|^environment$|^env$/iu; → const SECRET_KEY = /password/iu;
it("RH-BACKUPSTRIP: Settings go into a point without any field that may hold a secret, nested ones too; breaks: a provider's server password or a usage hub's key sits in the project's bucket", () => {
  expect(
    strippedSettings({
      theme: "dark",
      providers: { opencode: { serverUrl: "http://x", serverPassword: "p" } },
      usageLimitSources: [{ kind: "cliproxy", url: "u", managementKey: "k" }],
    }),
  ).toEqual({
    theme: "dark",
    providers: { opencode: { serverUrl: "http://x" } },
    usageLimitSources: [{ kind: "cliproxy", url: "u" }],
  });
});

// witness: apps/server/src/zerops/mateBackup.ts | ((input.retryAt === undefined || input.now >= input.retryAt) && → ((true) &&
it("RH-BACKUPDUE: An upload is due a day after the last, at once when none was ever made, and when nudged; after a failed one not before its retry time, an hour or a day when zcp keeps no backup; breaks: a Mate whose upload fails stages and sends its whole state every minute", () => {
  const day = 24 * 60 * 60 * 1000;
  expect(isDue({ lastAt: undefined, now: 5, nudged: false })).toBe(true);
  expect(isDue({ lastAt: 0, now: day - 1, nudged: false })).toBe(false);
  expect(isDue({ lastAt: 0, now: day, nudged: false })).toBe(true);
  expect(isDue({ lastAt: 0, now: 1, nudged: true })).toBe(true);
  expect(isDue({ lastAt: undefined, now: 5, nudged: false, retryAt: 10 })).toBe(false);
  expect(isDue({ lastAt: undefined, now: 10, nudged: false, retryAt: 10 })).toBe(true);
  expect(isDue({ lastAt: undefined, now: 5, nudged: true, retryAt: 10 })).toBe(true);
  expect(retryAfter("unsupported")).toBe(day);
  expect(retryAfter("grow_failed")).toBe(day / 24);
});

// witness: apps/server/src/zerops/mateBackup.ts | if (heads === undefined || heads.main > known.main || heads.engine > known.engine) { → if (heads === undefined) {
it.effect(
  "RH-BACKUPPLACE: A fetched point fills an empty disk: its database, its attachments and its environment id over the new ones the server made; a newer Mate's point is not placed; breaks: a restored Mate starts empty, opens a database it cannot read, or answers under a new environment id so every link to its conversations leads nowhere",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { stateDir, dbPath } = yield* ServerConfig.ServerConfig;
      const known = { main: KNOWN_MIGRATION_ID, engine: KNOWN_ENGINE_MIGRATION_ID };
      const point = (heads: { main: number; engine: number }) =>
        Effect.gen(function* () {
          const dir = yield* fs.makeTempDirectoryScoped();
          yield* fs.writeFileString(path.join(dir, "state.sqlite"), "db");
          yield* fs.makeDirectory(path.join(dir, "attachments"));
          yield* fs.writeFileString(path.join(dir, "attachments", "a.png"), "png");
          yield* fs.writeFileString(path.join(dir, "environment-id"), "env-old");
          yield* fs.writeFileString(
            path.join(dir, "manifest.json"),
            JSON.stringify({ format: FORMAT, heads }),
          );
          return dir;
        });
      yield* fs.makeDirectory(path.join(stateDir, "attachments"), { recursive: true });
      yield* fs.writeFileString(path.join(stateDir, "environment-id"), "env-new");
      const newer = yield* placePoint(
        yield* point({ main: KNOWN_MIGRATION_ID + 1, engine: KNOWN_ENGINE_MIGRATION_ID }),
        stateDir,
        dbPath,
        known,
      );
      expect(newer).toBe("a point of a newer Mate");
      expect(yield* fs.exists(dbPath)).toBe(false);
      const placed = yield* placePoint(
        yield* point({ main: KNOWN_MIGRATION_ID, engine: KNOWN_ENGINE_MIGRATION_ID }),
        stateDir,
        dbPath,
        known,
      );
      expect(placed).toBeNull();
      expect(yield* fs.readFileString(dbPath)).toBe("db");
      expect(yield* fs.readFileString(path.join(stateDir, "attachments", "a.png"))).toBe("png");
      expect(yield* fs.readFileString(path.join(stateDir, "environment-id"))).toBe("env-old");
    }).pipe(
      Effect.scoped,
      Effect.provide(
        ServerConfig.layerTest(process.cwd(), { prefix: "mate-backup-" }).pipe(
          Layer.provideMerge(NodeServices.layer),
        ),
      ),
    ),
);

// witness: apps/server/src/zerops/mateBackup.ts | : input.used || input.keepOnly → : input.keepOnly
it("RH-BACKUPDEFER: A restore found after a fresh start is placed only over a Mate nobody used; once a person used it the point is set aside; no point clears the hold, an unreadable one tries again; breaks: the restore that comes back after a fresh start throws away what the person did on it meanwhile", () => {
  const step = (
    outcome: string,
    more: Partial<{ off: boolean; used: boolean; keepOnly: boolean }> = {},
  ) => deferredStep({ outcome, off: false, used: false, keepOnly: false, ...more });
  expect(step("restored")).toBe("apply");
  expect(step("restored", { used: true })).toBe("keep");
  expect(step("restored", { keepOnly: true })).toBe("keep");
  expect(step("restored", { off: true, used: true })).toBe("clear");
  expect(step("none")).toBe("clear");
  expect(step("unsupported")).toBe("clear");
  expect(step("unreachable")).toBe("retry");
});

// witness: apps/server/src/zerops/mateBackup.ts | yield* fs.remove(at(DEFERRED_FILE), { force: true }); → yield* Effect.void;
it.effect(
  "RH-BACKUPONCE: A restore held for the next start is placed once over an unused fresh Mate, whose database is kept aside, and never over one a person used, whose state stays and whose point waits to be set aside; breaks: every restart places the old point again, or a person's messages on the fresh Mate vanish",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { stateDir, dbPath } = yield* ServerConfig.ServerConfig;
      const known = { main: KNOWN_MIGRATION_ID, engine: KNOWN_ENGINE_MIGRATION_ID };
      const fresh = (personRun: boolean) =>
        Effect.promise(async () => {
          const db = await openRaw(dbPath);
          db.exec("CREATE TABLE IF NOT EXISTS engine_run (trigger_json TEXT)");
          if (personRun) db.exec(`INSERT INTO engine_run VALUES ('{"kind":"person"}')`);
          db.close();
        });
      const hold = Effect.gen(function* () {
        const dir = path.join(stateDir, "backup-deferred.tmp");
        yield* fs.makeDirectory(dir, { recursive: true });
        yield* fs.writeFileString(path.join(dir, "state.sqlite"), "db");
        yield* fs.writeFileString(
          path.join(dir, "manifest.json"),
          JSON.stringify({ format: FORMAT, heads: known }),
        );
        yield* fs.writeFileString(path.join(stateDir, DEFERRED_FILE), '{"point":"p1"}');
      });
      yield* fs.makeDirectory(stateDir, { recursive: true });
      yield* fresh(true);
      yield* hold;
      expect(yield* applyDeferred(dbPath, known)).toBe("used");
      expect(yield* fs.exists(path.join(stateDir, DEFERRED_FILE))).toBe(false);
      expect(yield* fs.readFileString(path.join(stateDir, PENDING_FILE))).toContain(
        '"keepOnly":true',
      );
      expect(yield* fs.readFileString(dbPath)).not.toBe("db");
      yield* fs.remove(dbPath);
      yield* fs.remove(path.join(stateDir, PENDING_FILE));
      yield* fresh(false);
      yield* hold;
      expect(yield* applyDeferred(dbPath, known)).toBe("applied");
      expect(yield* fs.readFileString(dbPath)).toBe("db");
      expect((yield* fs.readDirectory(stateDir)).some((name) => name.includes(".fresh-"))).toBe(
        true,
      );
      expect(yield* fs.exists(path.join(stateDir, PENDING_FILE))).toBe(false);
      expect(yield* applyDeferred(dbPath, known)).toBe("none");
    }).pipe(
      Effect.scoped,
      Effect.provide(
        ServerConfig.layerTest(process.cwd(), { prefix: "mate-backup-" }).pipe(
          Layer.provideMerge(NodeServices.layer),
        ),
      ),
    ),
);
