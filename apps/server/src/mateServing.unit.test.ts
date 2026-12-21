import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { expect, it } from "@effect/vitest";

import { servingFileOf, writeServing, zcpReadsServingAsk } from "./mateServing.ts";

const id = "5e6ea4bc-0000-4000-8000-000000000001";

// witness: apps/server/src/mateServing.ts | encodeURIComponent(thread) → thread
it.effect(
  "AW-SERVING-FILE: A thread's serving file holds the HQ message id, with ask below it for an ask's turn, then empty once its turn serves none, under one encoded name per thread; breaks: zcp reads a stale or half-written id and chains the agent's ask to the wrong message",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const state = yield* fs.makeTempDirectoryScoped();
      const thread = "thread/one";
      const target = servingFileOf(state, thread);
      expect(target).toBe(`${state}/mate-serving/thread%2Fone`);
      expect(yield* writeServing(state, thread, { message: id, asks: true })).toBe(true);
      expect(yield* fs.readFileString(target)).toBe(`${id}\nask`);
      yield* writeServing(state, thread, { message: id, asks: false });
      expect(yield* fs.readFileString(target)).toBe(id);
      yield* writeServing(state, thread, { message: "", asks: true });
      expect(yield* fs.readFileString(target)).toBe("");
      expect(yield* fs.readDirectory(`${state}/mate-serving`)).toEqual(["thread%2Fone"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/mateServing.ts | Effect.as(false), → Effect.as(true),
it.effect(
  "AW-SERVING-UNWRITTEN: A serving file that cannot be written is said so, for the turn not to start; breaks: zcp reads the last turn's message and a person's ask joins another Mate's chain (review of b88)",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const state = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(`${state}/mate-serving`, "not a directory");
      expect(yield* writeServing(state, "thread", { message: id, asks: true })).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/mateServing.ts | capabilities?.includes("serving-ask") === true; → true;
it("AW-SERVING-ASK-ZCP: Only a zcp listing serving-ask is told an ask on the file's second line; breaks: an older zcp sends the id with the ask line as the message it serves, and HQ refuses every answer (review of b88)", () => {
  expect(zcpReadsServingAsk(["previews", "serving-ask"])).toBe(true);
  expect(zcpReadsServingAsk(["previews"])).toBe(false);
  expect(zcpReadsServingAsk(undefined)).toBe(false);
});
