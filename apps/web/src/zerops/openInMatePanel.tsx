import { addressOpenTarget } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useParams } from "@tanstack/react-router";
import { useCallback } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import { openBrowserOverApp } from "./browserOverApp";
import type { DraftOpening } from "./draftOpening";
import { resolveThreadRouteRef } from "../threadRoutes";
import { useOpenMate } from "./useOpenMate";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";

/** An address offered by the application, with the Mates that can show it in a panel. */
type OpenInMatePanel = (groupId: string, mates: ReadonlyArray<string>, url: string) => void;

function useCurrentConversation() {
  // Outside any route (a fixture) no conversation is open.
  const conversation =
    useParams({
      strict: false,
      shouldThrow: false,
      select: (params) => resolveThreadRouteRef(params),
    }) ?? null;
  const projectId = useEnvironmentProjectRef(conversation?.environmentId ?? null)?.projectId;
  return { conversation, projectId };
}

/** Shows the site in the browser beside the conversation. */
export function openSiteInPanel(conversation: ScopedThreadRef, url: string) {
  useRightPanelStore.getState().openSite(conversation, url);
}

function openAddress(groupId: string, url: string, conversation: ScopedThreadRef | null) {
  const target = addressOpenTarget(url, conversation, "open");
  if (target?.kind === "panel") openSiteInPanel(target.conversation, target.url);
  else if (target?.kind === "window") openBrowserOverApp(groupId, url);
}

/** Opens an offered address in its conversation's browser, or in the browser over the app. */
export function useOpenAddress() {
  return openAddress;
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

/** Opens what a press on a draft opens (`draftOpening`) in the conversation's panel. */
export function showDraft(conversation: ScopedThreadRef, opening: DraftOpening) {
  switch (opening.kind) {
    case "draft":
      return useRightPanelStore.getState().openDraft(conversation, opening.change);
    case "site":
      return openSiteInPanel(conversation, opening.site.url);
  }
}

/** An address to open: its URL, and the Mate whose computer serves it where one does (Dev). */
export interface AddressToOpen {
  readonly url: string;
  readonly groupId: string;
  readonly mateProjectId?: string | undefined;
}

/**
 * How an address opens beside the conversation (`AddressLink`'s host press; its ↗ is a new
 * window), where `addressOpenTarget` says: this conversation's panel, its own Mate's conversation,
 * or the Mate browser over the app.
 */
export function useOpenAddressBeside() {
  const { conversation, projectId } = useCurrentConversation();
  const openMate = useOpenMate();
  return useCallback(
    ({ url, groupId, mateProjectId }: AddressToOpen) => {
      const own =
        mateProjectId === undefined
          ? undefined
          : { mate: mateProjectId, conversationMate: projectId };
      const target = addressOpenTarget(url, conversation, "open", own);
      if (target?.kind === "panel") openSiteInPanel(target.conversation, target.url);
      else if (target?.kind === "mate")
        openMate({ projectId: target.projectId }, (thread) => openSiteInPanel(thread, target.url));
      else if (target?.kind === "window") openBrowserOverApp(groupId, url);
    },
    [conversation, openMate, projectId],
  );
}
