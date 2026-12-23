import { ConversationId } from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { makeChiefRestart } from "./ZeropsChiefRestart.ts";

const rotatedBy = (
  kept: Option.Option<{ readonly projectId: string | null }>,
  heard: ReadonlyArray<string | null>,
) =>
  Effect.gen(function* () {
    const ids: Array<string> = [];
    const restart = yield* makeChiefRestart({
      projectId: "mine",
      kept,
      conversations: Effect.succeed([ConversationId.make("one")]),
      deliver: (_conversation, _command, id) => Effect.sync(() => ids.push(id)),
    });
    let version = 10;
    for (const projectId of heard) yield* restart.heard(version++, projectId);
    return new Set(ids).size;
  });

// witness: apps/server/src/zerops/ZeropsChiefRestart.ts | was.value === isChief → was.value !== isChief
it.effect(
  "RH-CHIEFSAME: A Mate's sessions restart when the Mate becomes the Chief and when it stops being it, each time anew, and never when the mark comes again or moves between other Mates; breaks: everybody's agents lose their background work whenever somebody registers a Chief",
  () =>
    Effect.gen(function* () {
      const other = Option.some({ projectId: "another" });
      assert.strictEqual(yield* rotatedBy(other, ["another", "third", null, "third"]), 0);
      assert.strictEqual(yield* rotatedBy(other, ["mine", "mine"]), 1);
      assert.strictEqual(yield* rotatedBy(other, ["mine", null, "mine"]), 3);
      assert.strictEqual(yield* rotatedBy(Option.some({ projectId: "mine" }), ["mine"]), 0);
      assert.strictEqual(yield* rotatedBy(Option.none(), ["mine", "another"]), 1);
    }),
);
