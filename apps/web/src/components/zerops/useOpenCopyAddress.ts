import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useCallback } from "react";

import { useRightPanelStore } from "~/rightPanelStore";

/** Open a serving crew copy beside its conversation or in a browser tab. */
export function useOpenCopyAddress(thread: ScopedThreadRef | null) {
  return useCallback(
    (address: AppAddress) => {
      if (thread !== null) {
        useRightPanelStore.getState().openService(thread, address.host, address.url);
        return;
      }
      window.open(address.url, "_blank", "noopener,noreferrer");
    },
    [thread],
  );
}
