/**
 * Tell zcp that the person declined a value the agent asked them for, so a Draft it hands over
 * waits on it no more and a later request does not ask for it again. zcp keeps the decline however often it is told, so an unanswered tell is
 * retried; one zcp did not take settles the effect, said in the log.
 *
 * @module engine/effects/valueDeclined
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { ValueDeclinedPayload } from "../domain/decide.asks.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { ValueDeclined } from "../ports.ts";
import { ok } from "./shared.ts";

export const makeValueDeclined = Effect.gen(function* () {
  const port = yield* Effect.serviceOption(ValueDeclined);
  return {
    kind: "value.declined",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as ValueDeclinedPayload;
        if (Option.isNone(port)) return ok({ ...payload, result: { outcome: "no-zcp" } });
        const result = yield* Effect.interruptible(port.value.tell(payload));
        if (result.outcome === "unreachable")
          return { _tag: "Retry", reason: result.reason } as const;
        if (result.outcome === "failed")
          yield* Effect.logWarning("Mate engine: zcp did not take a declined value", {
            ...payload,
            ...result,
          });
        return ok({ ...payload, result });
      }),
  } satisfies EffectHandler;
});
