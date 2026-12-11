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
    /** Its Mate places Drafts by its copies (`readsAddressCopies`). */
    readonly readsCopies: boolean;
    readonly copies: Known<unknown>["state"] | undefined;
  };
}

/**
 * Whether the addresses are all known yet. A conversation's Mate that places its Drafts by its
 * copies knows a Draft's address only once they are read: until then the addresses are reading,
 * never ready without that Draft, so an address asked for is not called foreign.
 */
export function appAddressesRead({
  groupId,
  groupRead,
  detailReading,
  conversation,
}: AppAddressesReadInput): AppAddressesRead {
  const copiesReading =
    conversation !== undefined &&
    conversation.readsCopies &&
    (conversation.copies === undefined ||
      conversation.copies === "unread" ||
      conversation.copies === "reading");
  if (groupId === undefined)
    return conversation !== undefined && (!conversation.topologyRead || copiesReading)
      ? "reading"
      : "ready";
  if (groupRead === "unavailable") return "unavailable";
  return groupRead === "reading" || detailReading || copiesReading ? "reading" : "ready";
}

/**
 * Whether one Mate's own addresses are known: the application's are, and so are that Mate's routes
 * (`unreadMates`). Until both, its list says nothing rather than that it has no address.
 */
export function mateAddressesRead(
  read: AppAddressesRead,
  unreadMates: ReadonlySet<string>,
  mateProjectId: string,
): AppAddressesRead {
  return read === "ready" && unreadMates.has(mateProjectId) ? "reading" : read;
}
