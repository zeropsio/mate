import { addressOpenTarget, type OpeningPlace } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useParams } from "@tanstack/react-router";
import { useCallback } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import { openBrowserOverApp } from "./browserOverApp";
import { resolveThreadRouteRef } from "../threadRoutes";
import { useOpenMate } from "./useOpenMate";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";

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

/**
 * A change opened from the conversation (its card, its link, its row in the Mate's work) heads the
 * conversation's side panel, open or not: the panel shows what the chat asks about.
 */
export function chooseChangeInPanel(conversation: ScopedThreadRef, number: number) {
  useRightPanelStore.getState().choose(conversation, { kind: "draft", number });
}

/**
 * An address to open: its URL, its place (Production opens only in a new tab, `framedPlace`), and
 * the Mate whose computer serves it where one does (Dev).
 */
export interface AddressToOpen {
  readonly url: string;
  readonly place: OpeningPlace;
  readonly groupId: string;
  readonly mateProjectId?: string | undefined;
}

/**
 * The one way an address opens beside the conversation (`AddressLink`'s host press; its ↗ is a
 * new window), where `addressOpenTarget` says: this conversation's panel, its own Mate's
 * conversation, or the Mate browser over the app.
 */
export function useOpenAddress() {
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
