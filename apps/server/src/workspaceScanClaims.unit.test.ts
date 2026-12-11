import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";

import { makeWorkspaceScanClaims } from "./provider/workspaceScanClaims.ts";

// witness: apps/server/src/provider/workspaceScanClaims.ts | return { _tag: "Joined", scanEnded: Deferred.await(existing) } satisfies WorkspaceScanClaim; → return { _tag: "Joined", scanEnded: Effect.void } satisfies WorkspaceScanClaim;
it.effect(
  "AW-JOIN: A request for a folder's workspace scan that finds a scan already running there waits for that scan's end, so its answer is the scan's outcome, while another folder gets a scan of its own and a scan asked after the end starts anew; breaks: a menu told the scan is over a second before its commands arrive.",
  () =>
    Effect.gen(function* () {
      const claims = yield* makeWorkspaceScanClaims<string>();
      const owner = yield* claims.claim("claude", "/var/www");
      if (owner._tag !== "Owner") throw new Error("the first request should own the scan");
      expect((yield* claims.claim("claude", "/srv/other"))._tag).toBe("Owner");

      const joined = yield* claims.claim("claude", "/var/www");
      if (joined._tag !== "Joined") throw new Error("the second request should join the scan");
      const answered = yield* Ref.make(false);
      const waiter = yield* Effect.forkChild(
        joined.scanEnded.pipe(Effect.andThen(Ref.set(answered, true))),
      );
      for (let turn = 0; turn < 5; turn++) yield* Effect.yieldNow;
      expect(yield* Ref.get(answered)).toBe(false);

      yield* owner.release;
      yield* Fiber.join(waiter);
      expect(yield* Ref.get(answered)).toBe(true);
      expect((yield* claims.claim("claude", "/var/www"))._tag).toBe("Owner");
    }),
);
