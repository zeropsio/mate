/**
 * A save that never left (no link to the Mate) is unsent and waits for the link; a lost answer
 * stays uncertain and is never repeated automatically.
 */
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import {
  WS_METHODS,
  type EnvironmentId,
  type ProjectWriteFileInput,
  type ProjectWriteFileResult,
} from "@t3tools/contracts";
import type { EnvironmentRegistry } from "../../../connection/registry.ts";
import { request } from "../../../rpc/client.ts";
import { linkUp, neverLeft } from "../../../rpc/link.ts";
import { workspaceId } from "../../families/mateWorkspace.ts";
import { workspaceFailure } from "../../adapters/mateWorkspace.ts";
import type { OperationExecutor, SubmissionFault } from "../coordinator.ts";
import { STREAM_POLICY } from "../../streamMachine.ts";

const sendWrite = (
  registry: EnvironmentRegistry["Service"],
  environmentId: EnvironmentId,
  input: ProjectWriteFileInput,
) =>
  registry
    .run(environmentId, request(WS_METHODS.projectsWriteFile, input))
    .pipe(Effect.timeout(STREAM_POLICY.baselineTimeoutMs));

/** Where a save goes: the Mate's write, and its link coming up for a save that could not leave. */
export interface FileWriteWire {
  /** Fails as the link and the Mate fail it; the executor alone says what that means. */
  readonly write: (
    environmentId: EnvironmentId,
    input: ProjectWriteFileInput,
  ) => Effect.Effect<ProjectWriteFileResult, Effect.Error<ReturnType<typeof sendWrite>>>;
  /** Ends `true` when the Mate's link is up, `false` once this account no longer holds the Mate. */
  readonly linkUp: (environmentId: EnvironmentId) => Effect.Effect<boolean>;
}

/** Said while a save waits for its Mate's link; why a wait ends unsaved is its waiter's to say. */
const UNSENT_NOT_CONNECTED = "The Mate is not connected, so the file is saved once it is.";

export function makeFileWriteExecutor(options: {
  readonly current: () => boolean;
  readonly write: FileWriteWire["write"];
}): OperationExecutor {
  return {
    isCurrent: options.current,
    submit: (requestId, intent) =>
      Effect.gen(function* () {
        if (intent.kind !== "mate-write-file" || !options.current())
          return yield* Effect.fail({
            outcome: "definitive-refusal",
            message: "This account is no longer active.",
          } as const);
        const result = yield* options.write(intent.environmentId, intent.input).pipe(
          Effect.catchCause((cause): Effect.Effect<never, SubmissionFault> => {
            const error = Cause.findErrorOption(cause);
            // Not taken: the coordinator records a transient failure as unsent.
            if (Option.isSome(error) && neverLeft(error.value))
              return Effect.fail({ outcome: "transient", message: UNSENT_NOT_CONNECTED });
            const fault = workspaceFailure(Cause.squash(cause));
            return Effect.fail(
              fault.outcome === "transient"
                ? {
                    outcome: "uncertain-acceptance" as const,
                    message: "The save answer was lost. Read the file again before saving again.",
                  }
                : fault,
            );
          }),
        );
        if (!options.current())
          return yield* Effect.fail({
            outcome: "uncertain-acceptance",
            message: "The account changed before the save answered.",
          } as const);
        return {
          requestId,
          operationId: requestId,
          executor: "mate",
          affected: [
            {
              family: "mateWorkspaceFile",
              id: workspaceId({
                environmentId: intent.environmentId,
                input: { cwd: intent.input.cwd, relativePath: intent.input.relativePath },
              }),
            },
          ],
          handles: [],
          acceptance: { kind: "accepted", result },
          outcome: { kind: "pending" },
        };
      }),
  };
}

export const fileWriteWire = (registry: EnvironmentRegistry["Service"]): FileWriteWire => ({
  write: (environmentId, input) => sendWrite(registry, environmentId, input),
  linkUp: (environmentId) => linkUp(registry, environmentId),
});
