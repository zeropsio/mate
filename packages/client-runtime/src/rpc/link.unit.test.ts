import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";
import { EnvironmentId } from "@t3tools/contracts";

import type { ConnectionCatalogEntry } from "../connection/catalog.ts";
import type { EnvironmentRegistry } from "../connection/registry.ts";
import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import type { RpcSession } from "./session.ts";
import { ANSWER_LOST, answerOf, linkUp } from "./link.ts";

const mate = EnvironmentId.make("mate");

// witness: packages/client-runtime/src/rpc/link.ts | Stream.filter((entries) => !entries.has(environmentId)), → Stream.filter(() => false),
it.effect(
  "SCH-LINKGONE: A wait for a Mate's link ends, as not up, once the account no longer holds that Mate; breaks: a save held for a Mate removed or switched away waits forever, and every later save of that file with it",
  () =>
    Effect.gen(function* () {
      const session = yield* SubscriptionRef.make(Option.none<RpcSession>());
      const supervisor = { session } as unknown as EnvironmentSupervisor["Service"];
      const entries = yield* SubscriptionRef.make<
        ReadonlyMap<EnvironmentId, ConnectionCatalogEntry>
      >(new Map([[mate, {} as ConnectionCatalogEntry]]));
      const registry = {
        entries,
        followStream: <A, E, R>(_: EnvironmentId, stream: Stream.Stream<A, E, R>) =>
          Stream.provideService(stream, EnvironmentSupervisor, supervisor),
      } as unknown as EnvironmentRegistry["Service"];
      const waiting = yield* linkUp(registry, mate).pipe(
        Effect.timeoutOption("1 minute"),
        Effect.forkChild,
      );
      yield* SubscriptionRef.set(entries, new Map());
      yield* TestClock.adjust("1 minute");
      expect(yield* Fiber.join(waiting)).toEqual(Option.some(false));
    }),
);

// witness: packages/client-runtime/src/rpc/link.ts | Result.fail(ANSWER_LOST as typeof ANSWER_LOST) → Result.succeed(undefined as never)
it("SCH-LINKCUT: A request whose link is cut under it ends as an answer lost, a refusal as the Mate's own; breaks: a person whose Mate restarts reads the runtime's words about interrupted fibers", async () => {
  expect(await answerOf(Effect.interrupt)).toMatchObject({ failure: ANSWER_LOST });
  expect(await answerOf(Effect.fail("no"))).toMatchObject({ failure: "no" });
});
