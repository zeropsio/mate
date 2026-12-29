/**
 * Zerops writes to one service, following the process its answer names.
 *
 * @module data/operations/executors/serviceWrites
 */
import * as Effect from "effect/Effect";

import type { HqServiceDeletion } from "@t3tools/contracts";

import { serviceStands, type ServiceStatus } from "../../../zerops/platformStatus.ts";
import type { OperationReceipt } from "../../model.ts";
import type { IntentOf } from "../kind.ts";
import { pendingProcessReceipt } from "../processEnd.ts";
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

export const DELETION_UNCHECKED =
  "Mate could not check that the setup no longer needs this service, so it was not deleted. Try again.";
export const DELETION_NOT_STOPPED =
  "Zerops doesn't say this service is stopped, so it was not deleted.";
const DELETION_REFUSED = "The setup may still use this service, so it was not deleted.";

/**
 * The last word before a service and its data go (mate-hq S16b): HQ says yes for that very service,
 * as it reads the setup now, and Zerops, asked again, says it is stopped, which HQ's answer does
 * not cover. No answer, or one that does not read, is no yes. Throws what the person reads.
 */
export async function deletionAllowed(ask: {
  readonly hq: () => Promise<HqServiceDeletion>;
  readonly status: () => Promise<ServiceStatus | undefined>;
}): Promise<void> {
  const answer = await ask.hq().catch(() => {
    throw new Error(DELETION_UNCHECKED);
  });
  if (!answer.deletable) throw new Error(answer.reason ?? DELETION_REFUSED);
  if (serviceStands(await ask.status()) !== "stopped") throw new Error(DELETION_NOT_STOPPED);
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
    : pendingProcessReceipt(requestId, processId);
