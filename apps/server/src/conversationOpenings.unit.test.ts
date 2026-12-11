import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { makeConversationOpenings } from "./conversationOpenings.ts";

const synchronizes = (frame: string) => frame === "synchronized";

// witness: apps/server/src/conversationOpenings.ts | s.begun && s.opening === 0 → s.opening === 0
it.effect(
  "AW-OPENED: What waits for a socket's conversations goes once the one it opened has synchronized, without waiting out the time it gives a socket that opens none",
  () =>
    Effect.gen(function* () {
      const openings = yield* makeConversationOpenings;
      const frames = yield* Queue.unbounded<string>();
      let settledAt: string | undefined;
      const settled = yield* Effect.forkChild(
        openings
          .settled("1 second")
          .pipe(Effect.tap(() => Effect.sync(() => (settledAt = "settled")))),
      );
      const subscription = yield* Effect.forkChild(
        Stream.runDrain(openings.track(Stream.fromQueue(frames), synchronizes)),
      );
      yield* TestClock.adjust("100 millis");
      yield* Queue.offer(frames, "snapshot");
      yield* TestClock.adjust("100 millis");
      expect(settledAt).toBeUndefined();

      yield* Queue.offer(frames, "synchronized");
      yield* TestClock.adjust("10 millis");
      expect(settledAt).toBe("settled");
      yield* Fiber.join(settled);
      yield* Fiber.interrupt(subscription);
    }),
);

// witness: apps/server/src/conversationOpenings.ts | Effect.sleep(none) → Effect.void
it.effect(
  "AW-UNOPENED: A socket that opens no conversation waits the time given, and one still opening after it holds what waits until it synchronizes or ends",
  () =>
    Effect.gen(function* () {
      const alone = yield* makeConversationOpenings;
      let aloneAt = false;
      yield* Effect.forkChild(
        alone.settled("1 second").pipe(Effect.tap(() => Effect.sync(() => (aloneAt = true)))),
      );
      yield* TestClock.adjust("999 millis");
      expect(aloneAt).toBe(false);
      yield* TestClock.adjust("1 millis");
      expect(aloneAt).toBe(true);

      const late = yield* makeConversationOpenings;
      let lateAt = false;
      yield* Effect.forkChild(
        late.settled("1 second").pipe(Effect.tap(() => Effect.sync(() => (lateAt = true)))),
      );
      const frames = yield* Queue.unbounded<string>();
      yield* TestClock.adjust("800 millis");
      const subscription = yield* Effect.forkChild(
        Stream.runDrain(late.track(Stream.fromQueue(frames), synchronizes)),
      );
      yield* TestClock.adjust("5 seconds");
      expect(lateAt).toBe(false);
      // Ended without `synchronized` (a refusal, a closed socket): it opens nothing any more.
      yield* Fiber.interrupt(subscription);
      yield* TestClock.adjust("1 millis");
      expect(lateAt).toBe(true);
    }),
);
