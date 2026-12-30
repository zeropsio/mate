/**
 * Tell HQ when a taken task's brief reaches the agent. HQ keeps the first start, so an unanswered
 * tell can be retried. A refusal settles the effect.
 *
 * @module engine/effects/takenTasks
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { TaskStartedPayload } from "../domain/decide.taskChange.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { TakenTasks } from "../ports.ts";
import { ok } from "./shared.ts";

export const makeTaskStarted = Effect.gen(function* () {
  const port = yield* Effect.serviceOption(TakenTasks);
  return {
    kind: "task.started",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as TaskStartedPayload;
        if (Option.isNone(port)) return ok({ ...payload, result: { outcome: "no-hq" } });
        const result = yield* Effect.interruptible(port.value.started(payload));
        if (result.outcome === "unreachable") {
          return { _tag: "Retry", reason: `HQ did not answer: ${result.why}` } as const;
        }
        if (result.outcome === "refused") {
          yield* Effect.logWarning("Mate engine: HQ refused a taken task's start", {
            ...payload,
            status: result.status,
            reason: result.reason,
          });
        }
        return ok({ ...payload, result });
      }),
  } satisfies EffectHandler;
});
