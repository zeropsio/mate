/**
 * Sends a design write to its Mate. A write that could not leave is unsent and said so at once: a
 * hand edit never waits for a link to come back. A lost answer stays uncertain and is never sent
 * again; the design's own stream tells what happened (`designWriteShown`).
 */
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  DesignError,
  EnvironmentAuthorizationError,
  WS_METHODS,
  type DesignWriteInput,
  type EnvironmentId,
} from "@t3tools/contracts";
import type { EnvironmentRegistry } from "../../../connection/registry.ts";
import { request } from "../../../rpc/client.ts";
import { neverLeft } from "../../../rpc/link.ts";
import { mateDesignId } from "../../families/mateDesign.ts";
import type { OperationExecutor, SubmissionFault } from "../coordinator.ts";
import { STREAM_POLICY } from "../../streamMachine.ts";

const isDesignError = Schema.is(DesignError);
const isAuthorization = Schema.is(EnvironmentAuthorizationError);

const sendDesignWrite = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: DesignWriteInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.designsWrite, input))
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs));

export type DesignWriteSend = (
  environmentId: EnvironmentId,
  input: DesignWriteInput,
) => ReturnType<typeof sendDesignWrite>;

export const designWriteSend =
  (registry: EnvironmentRegistry["Service"]): DesignWriteSend =>
  (environmentId, input) =>
    sendDesignWrite(registry, environmentId, input);

/** Said when a write could not leave: the canvas keeps the edit undone. */
export const DESIGN_WRITE_NOT_CONNECTED = "The Mate is not connected, so nothing was written.";

export function makeDesignWriteExecutor(options: {
  readonly current: () => boolean;
  readonly send: DesignWriteSend;
}): OperationExecutor {
  return {
    isCurrent: options.current,
    submit: (requestId, intent) =>
      Effect.gen(function* () {
        if (intent.kind !== "mate-design-write" || !options.current())
          return yield* Effect.fail({
            outcome: "definitive-refusal",
            message: "This account is no longer active.",
          } as const);
        const result = yield* options
          .send(intent.environmentId as EnvironmentId, intent.input)
          .pipe(
            Effect.catchCause((cause): Effect.Effect<never, SubmissionFault> => {
              const error = Option.getOrUndefined(Cause.findErrorOption(cause));
              if (error !== undefined && neverLeft(error))
                return Effect.fail({ outcome: "transient", message: DESIGN_WRITE_NOT_CONNECTED });
              if (isDesignError(error) || isAuthorization(error))
                return Effect.fail({ outcome: "definitive-refusal", message: error.message });
              return Effect.fail({
                outcome: "uncertain-acceptance",
                message: "The Mate's answer to the edit was lost.",
              });
            }),
          );
        return {
          requestId,
          operationId: requestId,
          executor: "mate",
          affected: [
            {
              family: "mateDesign",
              id: mateDesignId({ environmentId: intent.environmentId, path: intent.input.path }),
            },
          ],
          handles: [],
          acceptance: { kind: "accepted", result },
          outcome: { kind: "pending" },
        };
      }),
  };
}
