import {
  EnvironmentAuthorizationError,
  WS_METHODS,
  type EnvironmentId,
  type ZeropsRunVersionCheckInput,
  type ZeropsRunVersionRefusal,
  type ZeropsRunVersionStartInput,
  type ZeropsVersionRun,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  EnvironmentNotRegisteredError,
  type EnvironmentRegistry,
} from "../../../connection/registry.ts";
import { EnvironmentRpcUnavailableError, request } from "../../../rpc/client.ts";
import type { OperationIntent, OperationReceipt } from "../../model.ts";
import type { AccountStore } from "../../store.ts";
import { makeOperations, type SubmissionFault } from "../coordinator.ts";

type Write = Extract<OperationIntent, { kind: "start-version-run" | "stop-version-run" }>;
type Reply<Value> =
  | { readonly kind: "answer"; readonly value: Value }
  | { readonly kind: "unavailable" | "uncertain"; readonly reason: string };

const isUnregistered = Schema.is(EnvironmentNotRegisteredError);
const isUnavailable = Schema.is(EnvironmentRpcUnavailableError);
const isUnauthorized = Schema.is(EnvironmentAuthorizationError);

export function makeRunVersionCommands({
  store,
  registry,
  available,
  hold,
  makeId,
}: {
  readonly store: AccountStore;
  readonly registry: EnvironmentRegistry["Service"];
  readonly available: (environmentId: EnvironmentId) => boolean;
  readonly hold: (environmentId: EnvironmentId) => () => void;
  readonly makeId: () => string;
}) {
  const unavailable = {
    kind: "unavailable",
    reason: "This Mate cannot run versions right now.",
  } as const;

  function write<Value extends ZeropsVersionRun | ZeropsRunVersionRefusal | null, Failure>(
    intent: Write,
    requestId: string,
    send: Effect.Effect<Value, Failure>,
  ): Promise<Reply<Value>> {
    if (!available(intent.environmentId)) return Promise.resolve(unavailable);
    // Hand the typed answer to this press. The account receipt keeps just the run handle and verdict.
    let reply: Reply<Value> = unavailable;
    const operations = makeOperations({
      store,
      makeId,
      executors: {
        mate: {
          isCurrent: () => available(intent.environmentId),
          submit: (id) =>
            send.pipe(
              Effect.map((value): OperationReceipt => {
                reply = { kind: "answer", value };
                const refusal = value !== null && "refused" in value ? value.refused : undefined;
                const runId = value !== null && "id" in value ? value.id : undefined;
                return {
                  requestId: id,
                  operationId: runId ?? id,
                  executor: "mate",
                  affected: [],
                  handles: runId === undefined ? [] : [runId],
                  acceptance:
                    refusal === undefined
                      ? { kind: "accepted" }
                      : { kind: "refused", code: refusal.code, reason: refusal.message },
                  outcome:
                    intent.kind === "stop-version-run" && refusal === undefined
                      ? { kind: "succeeded", evidence: "zcp answered the stop." }
                      : { kind: "pending" },
                };
              }),
              Effect.mapError((error): SubmissionFault => {
                if (isUnauthorized(error) || isUnregistered(error) || isUnavailable(error)) {
                  reply = { kind: "unavailable", reason: error.message };
                  return isUnauthorized(error)
                    ? { outcome: "definitive-refusal", message: error.message }
                    : { outcome: "transient", message: error.message, writeNotSent: true };
                }
                const message =
                  intent.kind === "start-version-run"
                    ? "The start hasn't answered. Waiting for this Mate to report the run."
                    : "The stop hasn't answered. The run stays here until this Mate reports that it ended.";
                reply = { kind: "uncertain", reason: message };
                return { outcome: "uncertain-acceptance", message };
              }),
            ),
        },
      },
    });
    const release = hold(intent.environmentId);
    return Effect.runPromise(operations.submit(intent, requestId))
      .then(() => reply)
      .finally(release);
  }

  return {
    check: (environmentId: EnvironmentId, input: ZeropsRunVersionCheckInput) =>
      available(environmentId)
        ? Effect.runPromise(
            registry.run(environmentId, request(WS_METHODS.zeropsRunVersionCheck, input)).pipe(
              Effect.match({
                onSuccess: (value) => ({ kind: "answer", value }) as const,
                onFailure: (error) => ({ kind: "unavailable", reason: error.message }) as const,
              }),
            ),
          )
        : Promise.resolve(unavailable),
    start: (
      environmentId: EnvironmentId,
      person: string,
      { request: requestId, ...input }: ZeropsRunVersionStartInput,
    ) =>
      write(
        { kind: "start-version-run", environmentId, person, input },
        requestId,
        registry.run(
          environmentId,
          request(WS_METHODS.zeropsRunVersionStart, { ...input, request: requestId }),
        ),
      ),
    stop: (environmentId: EnvironmentId, run: string) =>
      write(
        { kind: "stop-version-run", environmentId, input: { run } },
        makeId(),
        registry.run(environmentId, request(WS_METHODS.zeropsRunVersionStop, { run })),
      ),
  };
}
