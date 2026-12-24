/**
 * The engine's effect handlers, one per kind, as the worker finds them.
 *
 * @module engine/effects
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import type { Conversations } from "../Conversations.ts";
import { EffectHandlers, handlersOf, type EffectHandler } from "../outbox/EffectWorker.ts";
import { makeLeaseRelease } from "./leaseRelease.ts";
import { makeLeaseTask } from "./leaseTask.ts";
import { makeOriginAnswered } from "./originAnswered.ts";
import { makeProviderInterrupt } from "./providerInterrupt.ts";
import { makeProviderRespond } from "./providerRespond.ts";
import { makeProviderSend } from "./providerSend.ts";
import { makeProviderSteer } from "./providerSteer.ts";
import { makeProviderStopWork } from "./providerStopWork.ts";
import { makeRunPrepare } from "./runPrepare.ts";
import { makeSessionClose } from "./sessionClose.ts";
import { makeSessionOpen } from "./sessionOpen.ts";
import { makeTaskStarted } from "./takenTasks.ts";
import { makeValueDeclined } from "./valueDeclined.ts";

/**
 * Handlers of another owner kind's effects (the crew's), built with the engine's own conversations
 * at hand: a crew delivery tells a crewmate's conversation. Absent: the engine's own handlers only.
 */
export class EngineEffectExtensions extends Context.Service<
  EngineEffectExtensions,
  Effect.Effect<ReadonlyArray<EffectHandler>, never, Conversations>
>()("t3/engine/effects/EngineEffectExtensions") {}

export const layer = Layer.effect(
  EffectHandlers,
  Effect.gen(function* () {
    const extensions = yield* Effect.serviceOption(EngineEffectExtensions);
    const extra = Option.isSome(extensions) ? yield* extensions.value : [];
    return handlersOf(
      yield* makeRunPrepare,
      yield* makeSessionOpen,
      yield* makeProviderSend,
      yield* makeProviderSteer,
      yield* makeProviderInterrupt,
      yield* makeProviderStopWork,
      yield* makeProviderRespond,
      yield* makeSessionClose,
      yield* makeLeaseRelease,
      yield* makeLeaseTask,
      yield* makeTaskStarted,
      yield* makeOriginAnswered,
      yield* makeValueDeclined,
      ...extra,
    );
  }),
);
