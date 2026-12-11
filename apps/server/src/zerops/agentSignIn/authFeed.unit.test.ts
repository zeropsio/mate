import { expect, it } from "@effect/vitest";
import type { ZeropsAgentAuthSnapshot, ZeropsLogin } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { agentAuthFeed, type ZeropsAgentLoginByAgent } from "../ZeropsAgentLogin.ts";

/** One feed's latest value and its changes, as the three services hand them out. */
const source = <A>(initial: A) =>
  Effect.gen(function* () {
    const value = yield* Ref.make(initial);
    const changes = yield* Queue.unbounded<A>();
    const subscribed = yield* Deferred.make<void>();
    return {
      latest: Ref.get(value),
      subscribe: Effect.map(Ref.get(value), (latest) => ({
        latest,
        changes: Stream.fromQueue(changes),
      })).pipe(Effect.tap(() => Deferred.succeed(subscribed, undefined))),
      subscribed: Deferred.await(subscribed),
      set: (next: A) => Ref.set(value, next).pipe(Effect.andThen(Queue.offer(changes, next))),
    };
  });

const CODEX_SIGNED_OUT: ZeropsAgentAuthSnapshot = {
  available: true,
  agents: [
    {
      agentId: "codex",
      credPresent: false,
      flagOAuth: false,
      flagToken: false,
      providerAuth: "unknown",
      state: "not-authorized",
    },
  ],
};

// witness: apps/server/src/zerops/ZeropsAgentLogin.ts | agentLogin.latest]).pipe( → Effect.succeed(loginSub.latest)]).pipe(
it.effect(
  "ZS-AUTH-FEED: The sign-in feed publishes the agent rows with their sign-ins first, and again read afresh when a sign-in starts; breaks: a person who starts a sign-in keeps seeing the agent as idle and never gets its link",
  () =>
    Effect.gen(function* () {
      const auth = yield* source(CODEX_SIGNED_OUT);
      const logins = yield* source<ReadonlyArray<ZeropsLogin>>([]);
      const signIns = yield* source<ZeropsAgentLoginByAgent>({});
      const feed = yield* Stream.take(agentAuthFeed(auth, logins, signIns), 2).pipe(
        Stream.runCollect,
        Effect.forkScoped,
      );
      yield* signIns.subscribed;
      const startedAt = DateTime.makeUnsafe("2026-12-11T08:00:00.000Z");
      yield* signIns.set({ codex: { phase: "starting", startedAt } });

      const seen = Array.from(yield* Fiber.join(feed));

      expect(seen.map((snapshot) => snapshot.agents[0]?.login?.phase)).toEqual([
        undefined,
        "starting",
      ]);
    }).pipe(Effect.scoped),
);
