import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { isHostWindows } from "@t3tools/shared/hostProcess";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";

import { writeFileStringAtomically } from "./atomicWrite.ts";

// witness: apps/server/src/atomicWrite.ts | yield* staged.sync; → yield* Effect.void;
it.effect(
  "AW1: A whole-file write keeps the previous contents if syncing the replacement fails and publishes a complete file with owner-only access by default",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "atomic-write-" });
      const filePath = path.join(directory, "state.json");
      yield* fs.writeFileString(filePath, '{"previous":true}\n');

      const syncFailure = PlatformError.systemError({
        _tag: "Unknown",
        module: "FileSystem",
        method: "sync",
      });
      const fsWithFailedSync: FileSystem.FileSystem = {
        ...fs,
        open: (file, options) =>
          Effect.map(
            fs.open(file, options),
            (handle) =>
              new Proxy(handle, {
                get: (target, key) =>
                  key === "sync" ? Effect.fail(syncFailure) : Reflect.get(target, key),
              }),
          ),
      };
      const contents = '{"next":"příště"}\n';
      const write = writeFileStringAtomically({ filePath, contents });
      const failed = yield* Effect.exit(
        write.pipe(Effect.provideService(FileSystem.FileSystem, fsWithFailedSync)),
      );
      expect(yield* fs.readFileString(filePath)).toBe('{"previous":true}\n');
      expect(failed).toEqual(Exit.fail(syncFailure));

      yield* write;
      expect(yield* fs.readFileString(filePath)).toBe(contents);
      if (!(yield* isHostWindows)) {
        expect((yield* fs.stat(filePath)).mode & 0o777).toBe(0o600);
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);
