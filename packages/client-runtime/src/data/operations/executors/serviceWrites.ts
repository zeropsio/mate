/**
 * Zerops writes to one service, following the process its answer names.
 *
 * @module data/operations/executors/serviceWrites
 */
import * as Effect from "effect/Effect";

import type { OperationReceipt } from "../../model.ts";
import type { IntentOf } from "../kind.ts";
import { answeredReceipt } from "./answered.ts";
import { verb } from "./write.ts";

export function enableSubdomainAccessExecutor(platform: {
  readonly enableSubdomainAccess: (serviceId: string) => Promise<{ readonly processId: string }>;
}) {
  return (requestId: string, intent: IntentOf<"enable-subdomain-access">) =>
    Effect.map(
      verb(() => platform.enableSubdomainAccess(intent.serviceId)),
      ({ processId: opening }) =>
        processReceipt(requestId, { family: "service", id: intent.serviceId }, opening),
    );
}

/** The only caller of a service's deletion: a person's confirmed Delete (`delete-service`). */
export function deleteServiceExecutor(platform: {
  readonly deleteService: (
    serviceId: string,
  ) => Promise<{ readonly processId: string | undefined }>;
}) {
  return (requestId: string, intent: IntentOf<"delete-service">) =>
    Effect.map(
      verb(() => platform.deleteService(intent.serviceId)),
      ({ processId }) =>
        processReceipt(requestId, { family: "service", id: intent.serviceId }, processId),
    );
}

/** The operation's receipt for the process a write answered with; with none, the answer ends it. */
export const processReceipt = (
  requestId: string,
  /** What the write changed: the receipt's id where Zerops names no process. */
  target: Parameters<typeof answeredReceipt>[1],
  processId: string | undefined,
): OperationReceipt =>
  processId === undefined
    ? answeredReceipt(requestId, target)
    : {
        requestId,
        operationId: processId,
        executor: "zerops",
        affected: [{ family: "process", id: processId }],
        handles: [processId],
        acceptance: { kind: "accepted" },
        outcome: { kind: "pending" },
      };
