import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";

import { makeWorkspaceScanClaims } from "./provider/workspaceScanClaims.ts";

const settle = Effect.gen(function* () {
  for (let turn = 0; turn < 5; turn++) yield* Effect.yieldNow;
});

// witness: apps/server/src/provider/workspaceScanClaims.ts | : ({ _tag: "Joined", scanEnded: Deferred.await(existing) } as const); → : ({ _tag: "Joined", scanEnded: Effect.succeed("ended" as const) } as const);
it.effect(
  "AW-JOIN: A request for a folder's workspace scan that finds a scan already running there waits for that scan's end, so its answer is the scan's outcome, while another folder gets a scan of its own and a scan asked after the end starts anew; breaks: a menu told the scan is over a second before its commands arrive.",
  () =>
    Effect.gen(function* () {
      const claims = yield* makeWorkspaceScanClaims<string>();
      const ownerScope = yield* Scope.make();
      const owner = yield* claims.claim("claude", "/var/www").pipe(Scope.provide(ownerScope));
      expect(owner._tag).toBe("Owner");
      expect((yield* Effect.scoped(claims.claim("claude", "/srv/other")))._tag).toBe("Owner");

      const joined = yield* Effect.scoped(claims.claim("claude", "/var/www"));
      if (joined._tag !== "Joined") throw new Error("the second request should join the scan");
      const answered = yield* Ref.make(false);
      const waiter = yield* Effect.forkChild(
        joined.scanEnded.pipe(Effect.tap(() => Ref.set(answered, true))),
      );
      yield* settle;
      expect(yield* Ref.get(answered)).toBe(false);

      yield* Scope.close(ownerScope, Exit.void);
      expect(yield* Fiber.join(waiter)).toBe("ended");
      expect((yield* Effect.scoped(claims.claim("claude", "/var/www")))._tag).toBe("Owner");
    }),
);

// witness: apps/server/src/provider/workspaceScanClaims.ts | Exit.hasInterrupts(exit) ? "abandoned" : "ended" → "ended"
it.effect(
  "AW-CLAIM: A folder's scan claim is released however its request ends: a request interrupted right after it claimed leaves the folder free for the next one, and the requests waiting on it are told the scan was abandoned so one of them takes it over; breaks: a cancelled request leaves every later menu on that folder loading until the server restarts.",
  () =>
    Effect.gen(function* () {
      const claims = yield* makeWorkspaceScanClaims<string>();
      const owner = yield* Effect.forkChild(
        Effect.scoped(claims.claim("claude", "/var/www").pipe(Effect.andThen(Effect.never))),
      );
      yield* settle;
      const joined = yield* Effect.scoped(claims.claim("claude", "/var/www"));
      if (joined._tag !== "Joined") throw new Error("the second request should join the scan");
      const waiter = yield* Effect.forkChild(joined.scanEnded);
      yield* settle;

      yield* Fiber.interrupt(owner);
      expect(yield* Fiber.join(waiter)).toBe("abandoned");
      expect((yield* Effect.scoped(claims.claim("claude", "/var/www")))._tag).toBe("Owner");
    }),
);
