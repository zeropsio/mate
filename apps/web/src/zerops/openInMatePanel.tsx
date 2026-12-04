import { addressOpenTarget } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useParams, useRouter } from "@tanstack/react-router";
import { createContext, useCallback, type ReactNode } from "react";

import type { AppRouter } from "../router";
import { openChatWork } from "./chatWorkLocation";
import { useRightPanelStore, type WorkReference } from "../rightPanelStore";
import { resolveThreadRouteRef } from "../threadRoutes";
import { previewWindowLocation } from "./previewWindowLocation";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";

/** An address offered by the application, with the Mates that can show it in a panel. */
export type OpenInMatePanel = (
  groupId: string,
  mates: ReadonlyArray<string>,
  tab: string,
  url: string,
) => void;

export const OpenInMatePanelContext = createContext<OpenInMatePanel | null>(null);

function useCurrentConversation() {
  const conversation = useParams({
    strict: false,
    select: (params) => resolveThreadRouteRef(params),
  });
  const projectId = useEnvironmentProjectRef(conversation?.environmentId ?? null)?.projectId;
  return { conversation, projectId };
}

/** Opens an offered address in its conversation's panel or with the Mate bar. */
export function useOpenAddress() {
  const router = useRouter();
  return useCallback(
    (groupId: string, tab: string, url: string, conversation: ScopedThreadRef | null) => {
      const target = addressOpenTarget(url, conversation, "open");
      if (target?.kind === "panel") {
        useRightPanelStore.getState().openService(target.conversation, tab, target.url);
      } else if (target?.kind === "window") {
        const { publicHref } = router.buildLocation(previewWindowLocation(groupId, target.host));
        window.open(publicHref, "_blank", "noopener,noreferrer");
      }
    },
    [router],
  );
}

export function useOpenAddressForMates(): OpenInMatePanel {
  const { conversation, projectId } = useCurrentConversation();
  const openAddress = useOpenAddress();
  return useCallback<OpenInMatePanel>(
    (groupId, mates, tab, url) => {
      openAddress(
        groupId,
        tab,
        url,
        projectId !== undefined && mates.includes(projectId) ? conversation : null,
      );
    },
    [conversation, openAddress, projectId],
  );
}

export function OpenInMatePanelProvider({ children }: { readonly children: ReactNode }) {
  const open = useOpenAddressForMates();
  return <OpenInMatePanelContext value={open}>{children}</OpenInMatePanelContext>;
}

/** Opens a named draft's Work detail beside the conversation. */
export function showDraft(
  router: AppRouter,
  conversation: ScopedThreadRef,
  groupId: string,
  work: WorkReference,
) {
  openChatWork(router, conversation, { groupId, work });
}

/** A draft opens in Work in its Mate's conversation, or at its public address from elsewhere. */
export function useOpenDraft(groupId: string, mateProjectId: string) {
  const router = useRouter();
  const { conversation, projectId } = useCurrentConversation();
  const openAddress = useOpenAddress();
  return (work: WorkReference, site: { readonly service: string; readonly url: string }) => {
    if (conversation != null && projectId === mateProjectId) {
      showDraft(router, conversation, groupId, work);
    } else {
      openAddress(groupId, site.service, site.url, null);
    }
  };
}
