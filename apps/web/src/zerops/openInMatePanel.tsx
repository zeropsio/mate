import { addressOpenTarget, type AppAddress } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useParams } from "@tanstack/react-router";
import { createContext, useCallback, type ReactNode } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import { openBrowserOverApp } from "./browserOverApp";
import type { DraftOpening } from "./draftOpening";
import { resolveThreadRouteRef } from "../threadRoutes";
import { useOpenMate } from "./useOpenMate";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";

/** An address offered by the application, with the Mates that can show it in a panel. */
export type OpenInMatePanel = (groupId: string, mates: ReadonlyArray<string>, url: string) => void;

export const OpenInMatePanelContext = createContext<OpenInMatePanel | null>(null);

function useCurrentConversation() {
  const conversation = useParams({
    strict: false,
    select: (params) => resolveThreadRouteRef(params),
  });
  const projectId = useEnvironmentProjectRef(conversation?.environmentId ?? null)?.projectId;
  return { conversation, projectId };
}

/** Shows the site in the browser beside the conversation. */
export function openSiteInPanel(conversation: ScopedThreadRef, url: string) {
  useRightPanelStore.getState().openSite(conversation, url);
}

/** Opens an offered address in its conversation's browser, or in the browser over the app. */
export function openAddress(groupId: string, url: string, conversation: ScopedThreadRef | null) {
  const target = addressOpenTarget(url, conversation, "open");
  if (target?.kind === "panel") openSiteInPanel(target.conversation, target.url);
  else if (target?.kind === "window") openBrowserOverApp(groupId, url);
}

export function useOpenAddressForMates(): OpenInMatePanel {
  const { conversation, projectId } = useCurrentConversation();
  return useCallback<OpenInMatePanel>(
    (groupId, mates, url) => {
      openAddress(
        groupId,
        url,
        projectId !== undefined && mates.includes(projectId) ? conversation : null,
      );
    },
    [conversation, projectId],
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
      return openSiteInPanel(conversation, opening.site.url);
  }
}

/** A sheet away from the Draft's Mate opens its conversation to show the site there. */
export function useOpenDraftSite(mateProjectId: string) {
  const { conversation, projectId } = useCurrentConversation();
  const openMate = useOpenMate();
  return ({ url }: Pick<AppAddress, "url">) => {
    const show = (thread: ScopedThreadRef) => openSiteInPanel(thread, url);
    if (conversation != null && projectId === mateProjectId) {
      show(conversation);
    } else {
      openMate({ projectId: mateProjectId }, show);
    }
  };
}
