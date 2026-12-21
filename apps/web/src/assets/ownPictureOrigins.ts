import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { usePreparedConnection } from "~/state/session";

/**
 * The sites whose pictures are the reader's own: the page's and the Mate server's. A text's
 * picture on any other is shown only when the person asks (`classifyMarkdownImageSource`), since
 * the request alone would tell that site who reads the text and when.
 */
export function useOwnPictureOrigins(environmentId: EnvironmentId | null): ReadonlyArray<string> {
  const connection = usePreparedConnection(environmentId);
  const serverAddress = connection._tag === "Some" ? connection.value.httpBaseUrl : null;
  return useMemo(() => {
    // A render outside a browser (a test's) has no page of its own.
    const page = typeof window === "undefined" ? [] : [window.location.origin];
    return serverAddress === null ? page : [...page, serverAddress];
  }, [serverAddress]);
}
