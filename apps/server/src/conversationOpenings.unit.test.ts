import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { makeConversationOpenings } from "./conversationOpenings.ts";

const synchronizes = (frame: string) => frame === "synchronized";

// witness: apps/server/src/conversationOpenings.ts | Stream.filter((count) => count === 0) → Stream.filter(() => true)
it.effect(
  "AW-OPENED: What waits for a socket's conversations goes once the one it opens has synchronized or ended, and at once on a socket that opens none; breaks: the catalogs hold back the words of a conversation, or a guessed second holds back the catalogs",
  () =>
    Effect.gen(function* () {
      const openings = yield* makeConversationOpenings;
      yield* openings.settled;

      const opened = (end: "synchronized" | "closed") =>
        Effect.gen(function* () {
          const frames = yield* Queue.unbounded<string>();
          const subscription = yield* Effect.forkChild(
            Stream.runDrain(openings.track(Stream.fromQueue(frames), synchronizes)),
          );
          yield* TestClock.adjust("1 millis");
          let gone = false;
          yield* Effect.forkChild(
            Effect.andThen(
              openings.settled,
              Effect.sync(() => (gone = true)),
            ),
          );
          yield* Queue.offer(frames, "snapshot");
          yield* TestClock.adjust("5 seconds");
          const before = gone;
          if (end === "synchronized") yield* Queue.offer(frames, end);
          else yield* Fiber.interrupt(subscription);
          yield* TestClock.adjust("1 millis");
          yield* Fiber.interrupt(subscription);
          return { before, after: gone };
        });
      expect(yield* opened("synchronized")).toEqual({ before: false, after: true });
      expect(yield* opened("closed")).toEqual({ before: false, after: true });
    }),
);
