import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { expect, it } from "@effect/vitest";

import {
  awaitUpdateCommitted,
  beginLoaderAttempt,
  commitUpdateCandidate,
  isDarkCandidate,
} from "../update/UpdateCandidate.ts";
import { holdWhileDark } from "./mateUpdateHttp.ts";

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
      commitUpdateCandidate(0);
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

// witness: apps/server/src/zerops/mateUpdateHttp.ts |     ? awaitUpdateCommitted.pipe(Effect.andThen(answer)) →     ? answer
it.effect(
  "RH-DARKHOLD: A dark candidate holds a person's request until the commit and then answers it, while the loader's own routes answer at once; breaks: a page or HQ reaches a server nobody committed, or what they sent in the dark window is refused",
  () =>
    Effect.gen(function* () {
      beginLoaderAttempt({
        id: "14.ab12cd34.a",
        kind: "candidate",
        slot: "a",
        watchdogFd: undefined,
        statePath: undefined,
      });
      expect(yield* holdWhileDark("/api/mate/update/readiness", Effect.succeed("judged"))).toBe(
        "judged",
      );
      const held = yield* Effect.forkChild(
        holdWhileDark("/api/orchestration", Effect.succeed("answered")),
      );
      yield* Effect.yieldNow;
      expect(held.pollUnsafe()).toBeUndefined();
      commitUpdateCandidate(0);
      expect(yield* Fiber.join(held)).toBe("answered");
    }),
);
