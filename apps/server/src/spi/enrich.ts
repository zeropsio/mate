/**
 * An event as owned code reads it: the provider's event with the owned enrichments it carries
 * (`toolCall.ts`, `fileUse.ts`), and what of a tool item none of them could read.
 *
 * @module enrich
 */
import type { CanonicalItemType, ProviderRuntimeEvent, SpiEvent } from "@t3tools/contracts";

import { readFileUse } from "./fileUse.ts";
import { readToolCall } from "./toolCall.ts";

export interface Enriched {
  readonly event: SpiEvent;
  readonly unread: ReadonlyArray<{ readonly itemType: CanonicalItemType; readonly reason: string }>;
}

/** The event enriched; the same event where nothing is added. */
export const enrichedEvent = (event: ProviderRuntimeEvent): Enriched => {
  const call = readToolCall(event);
  const files = readFileUse(event);
  const unread = [call, files].flatMap((one) =>
    one.kind === "unrecognized" ? [{ itemType: one.itemType, reason: one.reason }] : [],
  );
  if (call.kind !== "toolCall" && files.kind !== "fileUse") return { event, unread };
  return {
    event: {
      ...event,
      ...(call.kind === "toolCall" ? { toolCall: call.call } : {}),
      ...(files.kind === "fileUse" ? { fileUse: files.use } : {}),
    },
    unread,
  };
};
