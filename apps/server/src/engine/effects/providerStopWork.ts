/**
 * `provider.stopWork` (process-bound, lane `control`): asks the driver to stop one piece of work it
 * started, by its native task id, the turn going on. Its return only records that it was asked: the
 * work ends on the driver's own word. Work that ended as the Stop was on its way needs no call.
 *
 * @module engine/effects/providerStopWork
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { RuntimeTaskId } from "@t3tools/contracts";

import { ProviderService } from "../../provider/Services/ProviderService.ts";
import type { WorkKey } from "../bridge/spi3.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { TurnPump } from "../pump/TurnPump.ts";
import { bounded, failed, liveHost, ok, recovering, timedOut } from "./shared.ts";

export const makeProviderStopWork = Effect.gen(function* () {
  const provider = yield* ProviderService;
  const pump = yield* TurnPump;

  return {
    kind: "provider.stopWork",
    run: (row) =>
      Effect.gen(function* () {
        const payload = row.payload as { readonly sessionId: string | null; readonly work: string };
        const host = yield* liveHost(
          provider,
          yield* pump.existing(row.conversationId),
          payload.sessionId,
        );
        if (host === undefined) return failed("No live session to stop it in.");
        const task = yield* host.nativeWork(payload.work as WorkKey);
        if (task === undefined) return ok({ ended: true });
        const answered = yield* bounded(
          provider.stopTask({ threadId: host.thread, taskId: RuntimeTaskId.make(task) }),
        );
        return Option.isNone(answered) ? timedOut : ok();
      }).pipe(Effect.catchCause(recovering)),
  } satisfies EffectHandler;
});
