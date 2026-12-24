import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";

import { makeWhereAhead, WHERE_AHEAD_MS } from "./whereAhead.ts";

const READ_MS = 1_000;

/** Where the work stands, a second's read each, numbered; a message says which it heard and when. */
const scene = Effect.gen(function* () {
  let reads = 0;
  const where = yield* makeWhereAhead((leases) =>
    Effect.sync(() => `${leases.join()} read ${++reads}`).pipe(Effect.delay(READ_MS)),
  );
  const message = (leases: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const sent = yield* Clock.currentTimeMillis;
      const fiber = yield* where.read(leases).pipe(
        Effect.flatMap((text) =>
          Effect.map(Clock.currentTimeMillis, (at) => ({ text, waited: at - sent })),
        ),
        Effect.forkChild({ startImmediately: true }),
      );
      yield* TestClock.adjust(READ_MS);
      return yield* Fiber.join(fiber);
    });
  return { where, message };
});

// witness: apps/server/src/zerops/whereAhead.ts | if (held !== null) return held; → if (held !== null) return yield* now(leases);
it.effect(
  "RH-AHEAD: A message sent after its person began to write goes with where the work stands at once, and one sent while that is still read waits only for the rest; breaks: every message waits up to two seconds before its agent hears it",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { where, message } = yield* scene;
        yield* where.ahead(["a"]);
        yield* TestClock.adjust(READ_MS);
        assert.deepStrictEqual(yield* message(["a"]), { text: "a read 1", waited: 0 });
        yield* where.ahead(["a"]);
        yield* TestClock.adjust(READ_MS - 100);
        assert.deepStrictEqual(yield* message(["a"]), { text: "a read 2", waited: 100 });
      }),
    ),
);

// witness: apps/server/src/zerops/whereAhead.ts | return yield* under === null ? now(leases) : Fiber.join(under); → return (under === null ? null : yield* Fiber.join(under)) ?? (yield* now(leases));
it.effect(
  "RH-AHEADSILENT: A message sent while where the work stands is still read waits for that one read, even where it answers nothing; breaks: with zcp down a message waits out its timeout twice",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let reads = 0;
        const where = yield* makeWhereAhead(() =>
          Effect.sync(() => {
            reads += 1;
            return null;
          }).pipe(Effect.delay(READ_MS)),
        );
        yield* where.ahead(["a"]);
        yield* TestClock.adjust(READ_MS - 100);
        const message = yield* where.read(["a"]).pipe(Effect.forkChild({ startImmediately: true }));
        // Long enough for a second read of its own to end too, so one is counted, not waited for.
        yield* TestClock.adjust(2 * READ_MS);
        assert.deepStrictEqual(
          { said: yield* Fiber.join(message), reads },
          { said: null, reads: 1 },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/whereAhead.ts | at - kept.at <= WHERE_AHEAD_MS → true
it.effect(
  "RH-AHEADSTALE: What was read while writing serves one message, of the same work, within half a minute; every other one reads its own; breaks: an agent starts on where the work stood before its own last turn, or minutes ago",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { where, message } = yield* scene;
        yield* where.ahead(["a"]);
        yield* TestClock.adjust(WHERE_AHEAD_MS + READ_MS);
        assert.strictEqual((yield* message(["a"])).text, "a read 2");
        yield* where.ahead(["a"]);
        yield* TestClock.adjust(READ_MS);
        assert.strictEqual((yield* message(["b"])).text, "b read 4");
        yield* where.ahead(["a"]);
        yield* TestClock.adjust(READ_MS);
        assert.strictEqual((yield* message(["a"])).text, "a read 5");
        assert.strictEqual((yield* message(["a"])).text, "a read 6");
      }),
    ),
);
