/**
 * Tell zcp that the person kept an origin outside GitHub in Mate (The origin tell): HQ records no
 * origin there, so zcp ends its ask of the address from this. zcp keeps the answer however often it
 * is told, so an unanswered tell is retried; a refusal settles the effect, said in the log.
 *
 * @module engine/effects/originAnswered
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { OriginAnsweredPayload } from "../domain/decide.asks.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { OriginAnswered } from "../ports.ts";
import { ok } from "./shared.ts";

export const makeOriginAnswered = Effect.gen(function* () {
  const port = yield* Effect.serviceOption(OriginAnswered);
  return {
    kind: "origin.answered",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as OriginAnsweredPayload;
        if (Option.isNone(port)) return ok({ ...payload, result: { outcome: "no-zcp" } });
        const result = yield* Effect.interruptible(port.value.tell(payload));
        if (result.outcome === "unreachable")
          return { _tag: "Retry", reason: result.reason } as const;
        if (result.outcome === "refused" || result.outcome === "failed") {
          yield* Effect.logWarning("Mate engine: zcp did not take an origin kept in Mate", {
            ...payload,
            ...result,
          });
        }
        return ok({ ...payload, result });
      }),
  } satisfies EffectHandler;
});
