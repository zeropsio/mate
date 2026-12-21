import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { expect, it } from "@effect/vitest";

import { servingFileOf, writeServing } from "./mateServing.ts";

// witness: apps/server/src/mateServing.ts | encodeURIComponent(thread) → thread
it.effect(
  "AW-SERVING-FILE: A thread's serving file holds the bare HQ message id, then empty once its turn serves none, under one encoded name per thread; breaks: zcp reads a stale or half-written id and chains the agent's ask to the wrong message",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const state = yield* fs.makeTempDirectoryScoped();
      const thread = "thread/one";
      const target = servingFileOf(state, thread);
      expect(target).toBe(`${state}/mate-serving/thread%2Fone`);
      yield* writeServing(state, thread, "5e6ea4bc-0000-4000-8000-000000000001");
      expect(yield* fs.readFileString(target)).toBe("5e6ea4bc-0000-4000-8000-000000000001");
      yield* writeServing(state, thread, "");
      expect(yield* fs.readFileString(target)).toBe("");
      expect(yield* fs.readDirectory(`${state}/mate-serving`)).toEqual(["thread%2Fone"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
