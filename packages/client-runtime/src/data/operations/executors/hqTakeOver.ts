/**
 * HQ as the owner of a member's take-over: a lost answer is read in the member's list once it is
 * read again.
 */
import * as Effect from "effect/Effect";
import { HqError, type HqApi } from "../../../zerops/hq/client.ts";
import type { OperationExecutor } from "../coordinator.ts";

export type TakeOverWrites = Pick<HqApi, "takeOver">;

export function makeTakeOverExecutor(options: {
  readonly api: TakeOverWrites;
  readonly current: () => boolean;
}): OperationExecutor {
  const refused = (message: string) => ({ outcome: "definitive-refusal" as const, message });
  return {
    isCurrent: options.current,
    submit: (requestId, intent) =>
      Effect.gen(function* () {
        if (!options.current())
          return yield* Effect.fail(refused("This Zerops sign-in has ended."));
        if (intent.kind !== "take-over-token")
          return yield* Effect.fail(refused("This action is unavailable."));
        const { takeOver } = options.api;
        const started = yield* Effect.tryPromise({
          try: () =>
            takeOver(intent.userId, intent.tokenId, {
              id: intent.id,
              ...(intent.ownerUserId === undefined ? {} : { ownerUserId: intent.ownerUserId }),
            }),
          catch: (cause) =>
            cause instanceof HqError && cause.kind === "refused"
              ? refused(cause.message)
              : {
                  outcome: "uncertain-acceptance" as const,
                  message: "This change may have gone through. Check it before trying again.",
                },
        });
        if (!options.current())
          return yield* Effect.fail({
            outcome: "uncertain-acceptance",
            message: "The account changed before the answer came.",
          } as const);
        return {
          requestId,
          operationId: requestId,
          executor: "hq",
          handles: [intent.tokenId],
          affected: [],
          acceptance: { kind: "accepted", result: { started } },
          outcome: { kind: "succeeded", evidence: "This change was answered." },
        };
      }),
  };
}
