/**
 * Where a Zerops Mate's socket is, for the origin HQ's ticket names. The connection's attempt dials
 * it (`resolver.ts`), and the page's boot entry opens the same address ahead of the app
 * (`data/adapters/mateTicketAhead.ts`), so the attempt can take that socket: one function makes
 * both, and the two are equal whenever the client names itself the same.
 *
 * Imports only modules with nothing to load at run time: the boot entry runs it ahead of the app's
 * bundle.
 *
 * @module connection/mateSocketAddress
 */
import type { AuthClientPresentationMetadata } from "@t3tools/contracts";
import { socketUrlFromWsBaseUrl } from "@t3tools/shared/basePath";

import { appendClientConnectionParams } from "../authorization/connectionParams.ts";
import { zeropsMateBaseUrl } from "../zerops/candidates.ts";

/**
 * Where a Mate's socket is, for the origin HQ's ticket names: the one address an attempt connects
 * to.
 */
export function zeropsMateSocketAddress(
  origin: string,
  clientMetadata: AuthClientPresentationMetadata | undefined,
): { readonly httpBaseUrl: string; readonly socketUrl: string } {
  const httpBaseUrl = zeropsMateBaseUrl(origin);
  const url = socketUrlFromWsBaseUrl(httpBaseUrl.replace(/^http/u, "ws"));
  appendClientConnectionParams(url, clientMetadata, "direct");
  return { httpBaseUrl, socketUrl: url.toString() };
}
