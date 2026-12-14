import {
  EnvironmentAuthorizationError,
  ZeropsMateUpdateError,
  type EnvironmentId,
  type ZeropsMateUpdateAnswer,
  type ZeropsMateUpdateTarget,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { EnvironmentNotRegisteredError } from "../../../connection/registry.ts";
import { EnvironmentRpcUnavailableError } from "../../../rpc/client.ts";
import type { OperationExecutor } from "../coordinator.ts";
import type { OperationReceipt } from "../../model.ts";

const denied = Schema.is(EnvironmentAuthorizationError);
const refused = Schema.is(ZeropsMateUpdateError);
const unavailable = Schema.is(EnvironmentRpcUnavailableError);
const unregistered = Schema.is(EnvironmentNotRegisteredError);
/** Said where the verb stands; the press is free again, since the Mate never received it. */
const MATE_UPDATE_UNSENT =
  "This Mate is not connected, so the update was not sent. Update again once it is.";
export function makeMateUpdateExecutor<E>(options: {
  readonly call: (
    environmentId: EnvironmentId,
    requestId: string,
    targets?: ReadonlyArray<ZeropsMateUpdateTarget>,
  ) => Effect.Effect<ZeropsMateUpdateAnswer, E>;
  readonly isCurrent: () => boolean;
}): OperationExecutor {
  return {
    isCurrent: () => options.isCurrent(),
    submit: (requestId, intent) =>
      Effect.gen(function* () {
        if (intent.kind !== "mate-update" || !options.isCurrent())
          return yield* Effect.fail({
            outcome: "definitive-refusal",
            message: "This account is no longer active.",
          } as const);
        const targets =
          intent.targets === undefined
            ? undefined
            : (["mate", "zcp"] as const).filter(
                (component) => intent.targets?.[component] !== undefined,
              );
        const value = yield* options.call(intent.environmentId, requestId, targets).pipe(
          Effect.catchCause((cause) => {
            const error = Cause.squash(cause);
            // Its link never came up: nothing left this browser, so the answer is not lost.
            if (unavailable(error) || unregistered(error))
              return Effect.fail({
                outcome: "definitive-refusal" as const,
                message: MATE_UPDATE_UNSENT,
              });
            return Effect.fail(
              denied(error) || (refused(error) && error.reason === "zcp-not-found")
                ? { outcome: "definitive-refusal" as const, message: error.message }
                : {
                    outcome: "uncertain-acceptance" as const,
                    message:
                      "The update answer was lost. Check the connection again; the update may have started.",
                  },
            );
          }),
        );
        if (!options.isCurrent())
          return yield* Effect.fail({
            outcome: "uncertain-acceptance",
            message: "The account changed before the update answered.",
          } as const);
        // Under the release loader the answer is only the request's acceptance: its receipt in
        // the Mate's update line settles it.
        if ("accepted" in value)
          return {
            requestId,
            operationId: requestId,
            executor: "mate",
            affected: [],
            handles: [],
            acceptance: {
              kind: "accepted",
              result: {
                alreadyCurrent: false,
                version: null,
                ...(value.bootId === undefined ? {} : { bootId: value.bootId }),
              },
            },
            outcome: { kind: "pending" },
          } satisfies OperationReceipt;
        return {
          requestId,
          operationId: requestId,
          executor: "mate",
          affected: [],
          handles: [],
          acceptance:
            value.error === undefined
              ? {
                  kind: "accepted",
                  result: {
                    alreadyCurrent: value.action === "none" && value.started !== true,
                    version:
                      value.action === "none" && value.started !== true
                        ? value.serverVersion
                        : null,
                    ...(value.bootId === undefined ? {} : { bootId: value.bootId }),
                  },
                }
              : { kind: "refused", reason: value.error },
          outcome:
            value.error !== undefined
              ? { kind: "failed", evidence: value.error }
              : value.action === "none" && value.started !== true
                ? { kind: "succeeded", evidence: "Already current." }
                : { kind: "pending" },
        } satisfies OperationReceipt;
      }),
  };
}
