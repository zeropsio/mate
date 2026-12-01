import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
import { previewWindowLocation } from "./previewWindow/previewWindow.logic";

/** Open beside the conversation, or with the application's Versions bar. */
export function useOpenCopyAddress(groupId: string | undefined, thread: ScopedThreadRef | null) {
  const router = useRouter();
  return useCallback(
    (address: AppAddress) => {
      if (thread !== null) {
        useRightPanelStore.getState().openService(thread, address.host, address.url);
        return;
      }
      const href =
        groupId === undefined
          ? address.url
          : router.buildLocation(previewWindowLocation(groupId, address.host)).href;
      window.open(href, "_blank", "noopener,noreferrer");
    },
    [groupId, router, thread],
  );
}
