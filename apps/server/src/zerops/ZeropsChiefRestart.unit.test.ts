import { ConversationId } from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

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
      commits: Stream.never,
      deliver: (_conversation, _command, id) =>
        Effect.sync(() => {
          ids.push(id);
          return { _tag: "Accepted" };
        }),
    });
    let version = 10;
    for (const projectId of heard) yield* restart.heard(version++, projectId);
    return new Set(ids).size;
  }).pipe(Effect.scoped);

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

// witness: apps/server/src/zerops/ZeropsChiefRestart.ts | result._tag === "Rejected" → result._tag === "Nothing"
it.effect(
  "RH-CHIEFOWED: A session that could not take its restart when the Chief's mark came or went takes it at its conversation's next step, once, and all of them do when they could not be listed; breaks: a Mate that stops being the Chief goes on with the Chief's tools, each refused by HQ, and without those of its own project",
  () =>
    Effect.gen(function* () {
      const [archived, listed] = [ConversationId.make("archived"), ConversationId.make("listed")];
      const told: Array<string> = [];
      let refuses = true;
      let lists = false;
      const commits = yield* Queue.unbounded<ConversationId>();
      const seen = yield* Queue.unbounded<void>();
      const restart = yield* makeChiefRestart({
        projectId: "mine",
        kept: Option.some({ projectId: "mine" }),
        conversations: Effect.sync(() => (lists ? [archived, listed] : undefined)),
        // A commit was handled once the next one is asked for.
        commits: Stream.fromEffectRepeat(
          Queue.offer(seen, undefined).pipe(Effect.andThen(Queue.take(commits))),
        ),
        deliver: (conversation) =>
          Effect.sync(() => {
            if (conversation === archived && refuses) return { _tag: "Rejected" };
            told.push(conversation);
            return { _tag: "Accepted" };
          }),
      });
      const step = (conversation: ConversationId) =>
        Queue.offer(commits, conversation).pipe(Effect.andThen(Queue.take(seen)));
      yield* Queue.take(seen);

      yield* restart.heard(1, null);
      assert.deepStrictEqual(told, []);
      lists = true;
      yield* step(listed);
      assert.deepStrictEqual(told, ["listed"]);
      yield* step(archived);
      assert.deepStrictEqual(told, ["listed"]);
      refuses = false;
      yield* step(archived);
      yield* step(archived);
      yield* step(listed);
      assert.deepStrictEqual(told, ["listed", "archived"]);
    }).pipe(Effect.scoped),
);
