import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { expect, it } from "@effect/vitest";

import { feedLoaderWatchdog } from "./update/LoaderWatchdog.ts";
import { whileWatchdogExtends } from "./update/UpdateCandidate.ts";

// witness: apps/server/src/update/LoaderWatchdog.ts | export const watchdogByte = (): "E" | "." => (isWatchdogExtending() ? "E" : "."); → export const watchdogByte = (): "E" | "." => ".";
it.effect(
  "AW-WATCHDOG: The server beats the loader's watchdog once a second with a dot, writes E at once as a snapshot or migration begins and every second while it runs, and stops feeding when the pipe closes; breaks: a long migration is a watchdog kill, or a stalled server is never killed",
  () =>
    Effect.gen(function* () {
      let written = "";
      let open = true;
      const feeder = yield* Effect.forkChild(
        feedLoaderWatchdog((byte) => {
          if (!open) return false;
          written += byte;
          return true;
        }),
      );
      yield* Effect.yieldNow;
      yield* TestClock.adjust("2 seconds");
      expect(written).toBe("...");
      const migrating = yield* Effect.forkChild(whileWatchdogExtends(Effect.sleep("2500 millis")));
      yield* Effect.yieldNow;
      expect(written).toBe("...E");
      yield* TestClock.adjust("2 seconds");
      expect(written).toBe("...EEE");
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(migrating);
      yield* TestClock.adjust("1 second");
      expect(written.endsWith(".")).toBe(true);
      open = false;
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(feeder);
    }),
);
