/**
 * `run.prepare` (replay-safe, lane `side`): the run's one admission, before the agent starts
 * work.
 *
 * Admission is asked here, for the run's principal and trigger, at the run's admitted
 * transition; a refusal, or an admission that broke, ends the run with its words before anything
 * of it ran. A door that could not say now (HQ silent on the standing of somebody away: a new
 * Mate's stand-up meeting HQ mid-deploy) is asked again over minutes first, and only then refuses.
 *
 * An admitted run that hears where the work stands also takes the gate's refusals its driver could
 * not tell the agent (`UnheardRefusals`), for its message; its outcome records them.
 *
 * @module engine/effects/runPrepare
 */
import * as Effect from "effect/Effect";
import * as Cause from "effect/Cause";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import type { Principal, RunTrigger } from "@t3tools/contracts";

import { ThreadToolPolicyRegistry } from "../../spi/threadToolPolicy.ts";

import { OWNER_RETRY } from "../outbox/EffectOutbox.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { TakenTasks, WorkWhere as WorkWherePort } from "../ports.ts";
import { conversationOfThread } from "../pump/TurnPump.ts";
import { makeAdmit } from "./admission.ts";
import { failed, ok } from "./shared.ts";

interface Payload {
  readonly runId: string;
  readonly instanceId: string | null;
  readonly principal: Principal;
  readonly trigger: RunTrigger;
  readonly where?: { readonly leases?: ReadonlyArray<string> };
  readonly followUpTask?: string;
}

export const makeRunPrepare = Effect.gen(function* () {
  const admit = yield* makeAdmit;
  const port = yield* Effect.serviceOption(WorkWherePort);
  const tasks = yield* Effect.serviceOption(TakenTasks);
  const policies = yield* Effect.serviceOption(ThreadToolPolicyRegistry);
  return {
    kind: "run.prepare",
    run: (row) =>
      Effect.scoped(
        Effect.gen(function* () {
          const payload = row.payload as Payload;
          const read =
            payload.where !== undefined && Option.isSome(port)
              ? yield* port.value.read(payload.where.leases ?? []).pipe(
                  Effect.catchCause((cause) =>
                    Cause.hasInterrupts(cause)
                      ? Effect.failCause(cause)
                      : Effect.as(Effect.logWarning("Work where read failed"), null),
                  ),
                  Effect.forkScoped({ startImmediately: true }),
                )
              : null;
          // Admission's outcome is its own: refused or broken, the run never goes without it.
          const refused = yield* admit(payload);
          // Asked again while the patient policy has tries left; its last try refuses here, with the
          // refusal's mark, never as a bare failure (which `decide` would let run).
          if (refused?.undetermined === true && row.attempt < OWNER_RETRY.maxAttempts)
            return { _tag: "Retry", reason: refused.words, patient: true } as const;
          if (refused !== null)
            return failed(refused.words, {
              refused: true,
              ...(refused.admission === undefined ? {} : { admission: refused.admission }),
              ...(refused.undetermined === true || refused.forNow === true ? { forNow: true } : {}),
            });
          const task = payload.followUpTask;
          const taken =
            task !== undefined && Option.isSome(tasks)
              ? yield* tasks.value.isTakenHere(task)
              : null;
          const takenTask = taken === null ? undefined : taken ? task : null;
          const where = read === null ? null : yield* Fiber.join(read);
          const unheard =
            payload.where !== undefined && Option.isSome(policies)
              ? yield* policies.value.unheard.take(
                  (thread) => conversationOfThread(thread) === row.conversationId,
                )
              : [];
          if (where === null && takenTask === undefined && unheard.length === 0) return ok();
          return ok({
            ...(where === null ? {} : { where }),
            ...(unheard.length === 0 ? {} : { refused: unheard }),
            ...(takenTask === undefined ? {} : { takenTask }),
          });
        }),
      ),
  } satisfies EffectHandler;
});
