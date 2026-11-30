import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { LeaseTaskPayload } from "../domain/decide.lease.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { LeaseTask } from "../ports.ts";
import { failed, ok } from "./shared.ts";

export const makeLeaseTask = Effect.gen(function* () {
  const port = yield* Effect.serviceOption(LeaseTask);
  return {
    kind: "lease.task",
    run: (row) =>
      Effect.gen(function* () {
        const { leaseId, taskId } = row.payload as LeaseTaskPayload;
        if (leaseId === null) return failed("zcp gave no acquisition time for this lease");
        if (Option.isNone(port)) return failed("zcp is unavailable on this server");
        const result = yield* Effect.interruptible(port.value.tell({ leaseId, taskId }));
        if (result.outcome === "unreachable") return { _tag: "Retry", reason: result.reason };
        if (result.outcome === "failed") return failed(result.reason);
        return ok({ leaseId, taskId, result });
      }),
  } satisfies EffectHandler;
});
