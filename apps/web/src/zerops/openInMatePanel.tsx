import { addressOpenTarget, type AppAddress } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useParams, useRouter } from "@tanstack/react-router";
import { createContext, useCallback, type ReactNode } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import type { DraftOpening } from "./draftOpening";
import { resolveThreadRouteRef } from "../threadRoutes";
import { previewWindowLocation } from "./previewWindowLocation";
import { useOpenMate } from "./useOpenMate";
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

/** Open or focus the site's browser tab beside the conversation. */
export function openSiteInPanel(conversation: ScopedThreadRef, service: string, url: string) {
  useRightPanelStore.getState().openService(conversation, service, url);
}

/** Opens an offered address in its conversation's panel or with the Mate bar. */
export function useOpenAddress() {
  const router = useRouter();
  return useCallback(
    (groupId: string, tab: string, url: string, conversation: ScopedThreadRef | null) => {
      const target = addressOpenTarget(url, conversation, "open");
      if (target?.kind === "panel") {
        openSiteInPanel(target.conversation, tab, target.url);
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

/** Opens what a press on a draft opens (`draftOpening`) in the conversation's panel. */
export function showDraft(conversation: ScopedThreadRef, opening: DraftOpening) {
  switch (opening.kind) {
    case "draft":
      return useRightPanelStore.getState().openDraft(conversation, opening.change);
    case "site":
      return openSiteInPanel(conversation, opening.site.service, opening.site.url);
  }
}

/** A sheet away from the Draft's Mate opens its conversation to show the site there. */
export function useOpenDraftSite(mateProjectId: string) {
  const { conversation, projectId } = useCurrentConversation();
  const openMate = useOpenMate();
  return ({ key, url }: Pick<AppAddress, "key" | "url">) => {
    const show = (thread: ScopedThreadRef) => openSiteInPanel(thread, key, url);
    if (conversation != null && projectId === mateProjectId) {
      show(conversation);
    } else {
      openMate({ projectId: mateProjectId }, show);
    }
  };
}
