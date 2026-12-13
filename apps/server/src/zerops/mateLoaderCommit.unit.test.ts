import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { expect, it } from "@effect/vitest";

import {
  awaitUpdateCommitted,
  beginLoaderAttempt,
  commitUpdateCandidate,
  isDarkCandidate,
} from "../update/UpdateCandidate.ts";

// witness: apps/server/src/update/UpdateCandidate.ts | isDarkCandidate() ? Effect.promise(() => openedAt) : Effect.void, → Effect.void,
it.effect(
  "RH-DARKOPEN: A loader's candidate stays dark, what waits for its commit waiting, until the commit opens it; a committed-kind start opens at once; breaks: a candidate nobody committed links to HQ, delivers or sets up, or a committed restart never opens",
  () =>
    Effect.gen(function* () {
      beginLoaderAttempt({
        id: "12.ab12cd34.a",
        kind: "candidate",
        slot: "a",
        watchdogFd: undefined,
        statePath: undefined,
      });
      expect(isDarkCandidate()).toBe(true);
      const waiting = yield* Effect.forkChild(awaitUpdateCommitted);
      yield* Effect.yieldNow;
      expect(waiting.pollUnsafe()).toBeUndefined();
      commitUpdateCandidate();
      yield* Fiber.join(waiting);
      expect(isDarkCandidate()).toBe(false);

      beginLoaderAttempt({
        id: "13.ab12cd34.b",
        kind: "committed",
        slot: "b",
        watchdogFd: undefined,
        statePath: undefined,
      });
      expect(isDarkCandidate()).toBe(false);
      yield* awaitUpdateCommitted;
    }),
);
