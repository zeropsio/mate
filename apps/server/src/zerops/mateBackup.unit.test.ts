import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { KNOWN_ENGINE_MIGRATION_ID } from "../engine/layer.ts";
import { KNOWN_MIGRATION_ID } from "../persistence/Migrations.ts";
import { answerOf, FORMAT, isDue, placePoint, strippedSettings } from "./mateBackup.ts";

// witness: apps/server/src/zerops/mateBackup.ts |   for (const line of stdout.trim().split("\n").reverse()) { →   for (const line of stdout.trim().split("\n")) {
it("MB-ANSWER: zcp's answer is its last JSON line, after its own notices, and an older zcp's usage text is no answer; breaks: a notice line read as the answer, or a usage line read as no backup", () => {
  expect(
    answerOf('[zcp] connected\n{"outcome":"unreachable"}\n{"outcome":"uploaded","point":"p2"}\n'),
  ).toEqual({ outcome: "uploaded", point: "p2" });
  expect(answerOf("Usage: zcp mate <status|update>\n")).toBeUndefined();
});

// witness: apps/server/src/zerops/mateBackup.ts | const SECRET_KEY = /password|secret|token|apikey|managementkey|^environment$|^env$/iu; → const SECRET_KEY = /password/iu;
it("MB-STRIP: Settings go into a point without any field that may hold a secret, nested ones too; breaks: a provider's server password or a usage hub's key sits in the project's bucket", () => {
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

// witness: apps/server/src/zerops/mateBackup.ts | }) => input.nudged || input.lastAt === undefined || input.now - input.lastAt >= DAY_MS; → }) => input.nudged || input.now - (input.lastAt ?? 0) >= DAY_MS;
it("MB-DUE: An upload is due a day after the last, at once when none was ever made, and when nudged", () => {
  const day = 24 * 60 * 60 * 1000;
  expect(isDue({ lastAt: undefined, now: 5, nudged: false })).toBe(true);
  expect(isDue({ lastAt: 0, now: day - 1, nudged: false })).toBe(false);
  expect(isDue({ lastAt: 0, now: day, nudged: false })).toBe(true);
  expect(isDue({ lastAt: 0, now: 1, nudged: true })).toBe(true);
});

// witness: apps/server/src/zerops/mateBackup.ts |   if (heads === undefined || heads.main > KNOWN_MIGRATION_ID || heads.engine > KNOWN_ENGINE_MIGRATION_ID) { →   if (heads === undefined) {
it.effect(
  "MB-PLACE: A fetched point fills an empty disk: its database, its attachments and its environment id over the new ones the server made; a newer Mate's point is not placed; breaks: a restored Mate starts empty, opens a database it cannot read, or answers under a new environment id so every link to its conversations leads nowhere",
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
