import type { Known } from "@t3tools/client-runtime/zerops/knowledge";

import type { AppAddressesRead } from "./useAppAddresses";

/** What the application's addresses are read for: its own page, or one Mate's conversation. */
export interface AppAddressesReadInput {
  /** The application, where the addresses are read under one. */
  readonly groupId: string | undefined;
  readonly groupRead: "reading" | "known" | "unavailable";
  /** HQ's detail of the application's changes is still on its way. */
  readonly detailReading: boolean;
  readonly conversation?: {
    /** The Mate's own topology, read where no application holds it. */
    readonly topologyRead: boolean;
    /** Its Mate's own routes are read (its holding's or its topology's): its dev sites stand on them. */
    readonly routesRead: boolean;
    /** Its Mate places Drafts by its copies (`readsAddressCopies`). */
    readonly readsCopies: boolean;
    readonly copies: Known<unknown>["state"] | undefined;
  };
}

/**
 * Whether the addresses are all known yet. A conversation's Mate knows its dev sites only once its
 * routes are read, and one that places its Drafts by its copies a Draft's address only once they
 * are read: until then the addresses are reading, never ready without that address, so an address
 * its browser opened (kept across a reload) is not called gone.
 */
export function appAddressesRead({
  groupId,
  groupRead,
  detailReading,
  conversation,
}: AppAddressesReadInput): AppAddressesRead {
  const mateReading =
    conversation !== undefined &&
    (!conversation.routesRead ||
      (conversation.readsCopies &&
        (conversation.copies === undefined ||
          conversation.copies === "unread" ||
          conversation.copies === "reading")));
  if (groupId === undefined)
    return conversation !== undefined && (!conversation.topologyRead || mateReading)
      ? "reading"
      : "ready";
  if (groupRead === "unavailable") return "unavailable";
  return groupRead === "reading" || detailReading || mateReading ? "reading" : "ready";
}
