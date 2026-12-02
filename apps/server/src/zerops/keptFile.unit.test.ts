import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import { make, emptyTaskEntry } from "./ZeropsTaskLedger.ts";

// witness: apps/server/src/zerops/keptFile.ts | reason._tag === "NotFound" → reason._tag === "NotFound" || reason._tag === "PermissionDenied"
it.effect(
  "RH+2: A Mate sets an unreadable ledger aside before keeping changes, starts empty when absent, and retains entries it cannot decode; breaks: a new task overwrites the only copy of a ledger",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const at = 1_798_000_000_000;
      yield* TestClock.setTime(at);
      const unknownEntry = { futureFormat: [1, 2, 3] };
      const knownEntry = { ...emptyTaskEntry, stopped: "closed" };
      const mixed = JSON.stringify({ older: knownEntry, unknown: unknownEntry });
      const cases = [
        { contents: "unfinished document", quarantine: true },
        { contents: mixed, readDenied: true, quarantine: true },
        { contents: mixed, readDenied: true, moveDenied: true },
        { contents: mixed, kept: true },
        {},
      ];
      for (const scenario of cases) {
        yield* Effect.gen(function* () {
          const { stateDir } = yield* ServerConfig.ServerConfig;
          const name = "automated-tasks.json";
          const file = path.join(stateDir, name);
          const saved = `${name}.unreadable-${at}`;
          if (scenario.contents !== undefined) yield* fs.writeFileString(file, scenario.contents);
          const denied = (method: string) =>
            Effect.fail(
              PlatformError.systemError({ _tag: "PermissionDenied", module: "FileSystem", method }),
            );
          const ledger = yield* make.pipe(
            Effect.provideService(FileSystem.FileSystem, {
              ...fs,
              readFileString: (name, encoding) =>
                name === file && scenario.readDenied
                  ? denied("readFileString")
                  : fs.readFileString(name, encoding),
              rename: (from, to) =>
                from === file && scenario.moveDenied ? denied("rename") : fs.rename(from, to),
            }),
          );
          expect(yield* ledger.entry("older")).toEqual(scenario.kept ? knownEntry : undefined);
          yield* ledger.update("new", (entry) => ({ ...entry, stopped: "new task stopped" }));
          const aside = (yield* fs.readDirectory(stateDir)).filter((entry) =>
            entry.startsWith(`${name}.unreadable-`),
          );
          expect(aside).toEqual(scenario.quarantine ? [saved] : []);
          if (scenario.quarantine) {
            expect(yield* fs.readFileString(path.join(stateDir, saved))).toEqual(scenario.contents);
          }
          const kept = yield* fs.readFileString(file);
          if (scenario.moveDenied) expect(kept).toEqual(scenario.contents);
          else {
            expect(JSON.parse(kept)).toEqual({
              ...(scenario.kept ? { older: knownEntry, unknown: unknownEntry } : {}),
              new: { ...emptyTaskEntry, stopped: "new task stopped" },
            });
          }
        }).pipe(Effect.provide(ServerConfig.layerTest(process.cwd(), { prefix: "kept-ledger-" })));
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);
