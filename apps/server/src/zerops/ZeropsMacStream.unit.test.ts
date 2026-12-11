import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

import { decodeMacViewRecord } from "./mac/MacHost.ts";
import { MAC_UNREADABLE, make, readMacFile } from "./ZeropsMacStream.ts";

// witness: apps/server/src/zerops/ZeropsMacStream.ts | read.kind === "absent" ? undefined : read.kind === "read" ? read.value : MAC_UNREADABLE, → read.kind === "absent" ? undefined : read.kind === "read" ? read.value : undefined,
it.effect(
  "RH-MACUNREAD: A Mate whose Mac pairing file is there but cannot be read shows the Mac view as unreadable, never as no Mac paired; breaks: a Mate tells its person to pair a Mac that is paired while its pairing file cannot be read",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* fs.makeTempDirectoryScoped();
      const view = path.join(dir, "view.json");
      expect(yield* readMacFile(view, decodeMacViewRecord)).toBeUndefined();
      yield* fs.writeFileString(view, "{ half a document");
      expect(yield* readMacFile(view, decodeMacViewRecord)).toBe(MAC_UNREADABLE);
      yield* fs.writeFileString(view, JSON.stringify({ app: "Notes", at: 1 }));
      expect(yield* readMacFile(view, decodeMacViewRecord)).toEqual({ app: "Notes", at: 1 });

      // The view draws what the read said: unreadable, not "not-paired".
      yield* fs.writeFileString(view, "{ half a document");
      const stream = yield* make({
        pairCommands: ["pair"],
        removeCommands: ["remove"],
        readRecord: readMacFile(view, decodeMacViewRecord).pipe(
          Effect.map((read) => (read === MAC_UNREADABLE ? read : undefined)),
          Effect.provideService(FileSystem.FileSystem, fs),
        ),
        readView: Effect.succeed(undefined),
        watch: Effect.succeed({ next: Effect.never }),
        forget: Effect.void,
        openStream: () => Effect.die("no stream while the pairing is unreadable"),
        runDevice: () => Effect.die("no device while the pairing is unreadable"),
      });
      const events = yield* stream.subscribe;
      const settled = yield* events.pipe(
        Stream.filter((event) => event.type === "state" && event.status !== "connecting"),
        Stream.take(1),
        Stream.runCollect,
      );
      expect(settled).toEqual([
        { type: "state", status: "unreadable", inUse: false, removeCommands: ["remove"] },
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
