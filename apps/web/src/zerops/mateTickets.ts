/**
 * Where the web's Mate connections get their tickets
 * (`zeropsio/mate-hq:docs/architecture/identity-and-access.md`, "Opening a Mate"): the HQ this
 * build names, signed in to as the open account in the Mate's organisation, one API per
 * organisation for the account's lifetime (`accountHqApi`). With no account open, an attempt waits
 * for the next try.
 */
import type { ZeropsApiClient } from "@t3tools/client-runtime/zerops";

import { setMateTicketHq } from "~/connection/platform";

import { accountHqApi, configuredHq } from "./accountHq";

/** The open account's tickets, until the returned close. */
export function openMateTickets(client: ZeropsApiClient): () => void {
  return setMateTicketHq((orgId) => accountHqApi(client, orgId, configuredHq()));
}
