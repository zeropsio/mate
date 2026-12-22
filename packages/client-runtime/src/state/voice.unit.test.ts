import { EnvironmentId, type VoiceCallState, WS_METHODS } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";

import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import type { RpcSession } from "../rpc/session.ts";
import { voiceCallStates } from "./voice.ts";

const answering = (states: Stream.Stream<VoiceCallState>) =>
  Option.some({
    client: { [WS_METHODS.subscribeVoiceCall]: () => states },
  } as unknown as RpcSession);

// witness: packages/client-runtime/src/state/voice.ts | { onInterrupted: Effect.void } → {}
it.effect(
  "CF-CALLRESTART: A call whose Mate restarts under it is listened to again on the link's next session; breaks: no server holds the call, so nothing hangs it up when its page is gone and it goes on costing",
  () =>
    Effect.gen(function* () {
      const session = yield* SubscriptionRef.make(
        answering(Stream.concat(Stream.make({ ended: null }), Stream.fromEffect(Effect.interrupt))),
      );
      const heard = yield* Deferred.make<void>();
      const listening = yield* voiceCallStates("call-1").pipe(
        Stream.tap(() => Deferred.succeed(heard, undefined)),
        Stream.takeUntil((state) => state.ended !== null),
        Stream.runCollect,
        Effect.provideService(EnvironmentSupervisor, {
          session,
          target: { environmentId: EnvironmentId.make("mate") },
        } as unknown as EnvironmentSupervisor["Service"]),
        Effect.exit,
        Effect.forkChild,
      );
      yield* Deferred.await(heard);
      yield* TestClock.adjust("1 second");
      yield* SubscriptionRef.set(session, answering(Stream.make({ ended: "moved" })));
      expect(yield* Fiber.join(listening)).toMatchObject({
        _tag: "Success",
        value: expect.arrayContaining([{ ended: "moved" }]),
      });
    }),
);
