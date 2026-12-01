import { addressOpenTarget } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useParams, useRouter } from "@tanstack/react-router";
import { createContext, useCallback, type ReactNode } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import type { DraftOpening, DraftSite } from "./draftOpening";
import { resolveThreadRouteRef } from "../threadRoutes";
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
        const { publicHref } = router.buildLocation({
          to: "/view/$groupId",
          params: { groupId },
          search: { at: target.host },
        });
        window.open(publicHref, "_blank", "noopener,noreferrer");
      }
    },
    [router],
  );
}

export function OpenInMatePanelProvider({ children }: { readonly children: ReactNode }) {
  const { conversation, projectId } = useCurrentConversation();
  const openAddress = useOpenAddress();
  const open = useCallback<OpenInMatePanel>(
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
  return <OpenInMatePanelContext value={open}>{children}</OpenInMatePanelContext>;
}

/** Opens what a press on a draft opens (`draftOpening`) in the conversation's panel. */
export function showDraft(conversation: ScopedThreadRef, opening: DraftOpening) {
  const panel = useRightPanelStore.getState();
  switch (opening.kind) {
    case "draft":
      return panel.openDraft(conversation, opening.change);
    case "site":
      return panel.openService(conversation, opening.site.service, opening.site.url);
  }
}

/** The Draft pane uses zcp's on-demand frame in its conversation. A window needs a public address. */
export function useOpenDraft(
  groupId: string,
  mateProjectId: string,
  opening: DraftOpening | undefined,
  draftSite: DraftSite | undefined,
): (() => void) | undefined {
  const { conversation, projectId } = useCurrentConversation();
  const openAddress = useOpenAddress();
  if (opening === undefined) return undefined;
  if (conversation !== null && projectId === mateProjectId)
    return () => showDraft(conversation, opening);
  const site = opening.kind === "site" ? opening.site : draftSite;
  return site === undefined ? undefined : () => openAddress(groupId, site.service, site.url, null);
}
