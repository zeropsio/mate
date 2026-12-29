/**
 * An archive's replay-safe release of one holding through zcp. zcp checks for unsaved work and
 * sharers. Its holding ID makes a repeat safe even after the pool reused the alias.
 */
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { LeaseReleaseTarget } from "@t3tools/contracts";

import { Conversations } from "../Conversations.ts";
import { sameHolding } from "../domain/decide.lease.ts";
import { leaseHoldingId } from "../domain/state.ts";
import type { EffectHandler } from "../outbox/EffectWorker.ts";
import { LeaseRelease } from "../ports.ts";
import { ok } from "./shared.ts";

export const makeLeaseRelease = Effect.gen(function* () {
  const port = yield* Effect.serviceOption(LeaseRelease);
  const conversations = yield* Conversations;

  return {
    kind: "lease.release",
    run: (row) =>
      Effect.gen(function* () {
        const state = yield* conversations.state(row.conversationId).pipe(Effect.option);
        if (Option.isNone(state)) {
          return { _tag: "Retry", reason: "the conversation's record could not be read" } as const;
        }
        const target = row.payload as LeaseReleaseTarget;
        if (
          !state.value.archived ||
          !state.value.leases.some(({ lease }) => sameHolding(target, lease))
        ) {
          return ok({ outcome: "withdrawn" });
        }
        const leaseId = leaseHoldingId(target);
        if (leaseId === null) {
          return ok({ outcome: "failed", reason: "zcp did not name the identity of this holding" });
        }
        if (Option.isNone(port)) {
          return ok({ outcome: "failed", reason: "this server has no zcp to release the holding" });
        }
        const answer = yield* Effect.interruptible(port.value.release({ leaseId }));
        if (answer.outcome === "unanswered") {
          return { _tag: "Retry", reason: answer.reason, patient: true } as const;
        }
        return ok(answer);
      }),
  } satisfies EffectHandler;
});
