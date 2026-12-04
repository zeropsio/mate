import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useLocation, useRouter } from "@tanstack/react-router";
import { useCallback, useLayoutEffect } from "react";

import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type WorkPageTarget,
} from "../rightPanelStore";
import type { AppRouter } from "../router";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import { buildThreadRouteParams, resolveThreadRouteRef } from "../threadRoutes";
import { workKey, workSearch, workSelection, type WorkSearch } from "./mainViewSwitch";

export function openChatWork(router: AppRouter, thread: ScopedThreadRef, target: WorkPageTarget) {
  const store = useRightPanelStore.getState();
  if (target.work === undefined) {
    clearChatWork(router);
    store.openWork(thread, target);
    return;
  }
  const key = workKey(target.work);
  const search = { work: key, workApp: target.groupId };
  const location = router.state.location;
  const draft = /^\/draft\/([^/]+)$/u.exec(location.pathname);
  const draftId = draft === null ? undefined : DraftId.make(decodeURIComponent(draft[1]!));
  const session =
    draftId === undefined ? undefined : useComposerDraftStore.getState().getDraftSession(draftId);
  const sameDraft =
    session?.environmentId === thread.environmentId && session.threadId === thread.threadId;
  const destination =
    draftId !== undefined && sameDraft
      ? { to: "/draft/$draftId" as const, params: { draftId } }
      : { to: "/$environmentId/$threadId" as const, params: buildThreadRouteParams(thread) };
  const sameChat = router.buildLocation(destination).pathname === location.pathname;
  store.openWork(thread, { ...target, inAddress: true });
  if (sameChat && location.search.work === key && location.search.workApp === target.groupId)
    return;
  void router.navigate({
    ...destination,
    search: (previous) => ({ ...(sameChat ? previous : {}), ...search }),
  });
}

/** Project the address into the conversation's tab strip. Other tabs keep their own state. */
export function useChatWorkLocation(thread: ScopedThreadRef, groupId: string | undefined) {
  const router = useRouter();
  const { work, workApp } = useLocation({
    select: (location) => workSearch(location.search),
    structuralSharing: true,
  });
  const app = workApp ?? groupId;
  useLayoutEffect(() => {
    const store = useRightPanelStore.getState();
    const panel = selectThreadRightPanelState(store.byThreadKey, thread);
    const selection = work === undefined ? null : workSelection(work);
    const id = selection === null || app === undefined ? null : `work:${app}`;
    const addressed = panel.surfaces.find((surface) => surface.id === id);
    for (const surface of panel.surfaces) {
      if (surface.kind === "work" && surface.inAddress === true && surface.id !== id)
        store.closeSurface(thread, surface.id);
    }
    if (selection === null || app === undefined) return;
    if (
      addressed?.kind === "work" &&
      addressed.inAddress === true &&
      addressed.work !== undefined &&
      workKey(addressed.work) === work
    ) {
      if (!panel.isOpen || panel.activeSurfaceId !== addressed.id)
        store.activateSurface(thread, addressed.id);
      return;
    }
    store.openWork(thread, { groupId: app, work: selection, inAddress: true });
  }, [app, thread, work]);

  return useCallback(() => clearChatWork(router), [router]);
}

function clearChatWork(router: AppRouter) {
  if (router.state.location.search.work === undefined) return;
  void router.navigate({
    to: ".",
    search: ({ work: _work, workApp: _app, ...rest }) => rest,
  });
}

export function useWorkConversation(
  route: string | null,
  work: WorkSearch,
  workThread: ScopedThreadRef | null = null,
) {
  const router = useRouter();
  if (route === null) {
    if (workThread === null) return undefined;
    return () => {
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(workThread),
        search: work,
      });
    };
  }
  const { pathname, search } = new URL(route, DEFAULT_HOSTED_APP_URL);
  const [, door, id, rest] = pathname.split("/");
  if (!door || !id || rest !== undefined) return undefined;
  return () => {
    if (door === "mate") {
      const projectId = decodeURIComponent(id);
      const task = new URLSearchParams(search).get("task");
      void router.navigate({
        to: "/mate/$projectId",
        params: { projectId },
        search: task === null ? work : { ...work, task },
      });
    } else {
      const ref = resolveThreadRouteRef({
        environmentId: decodeURIComponent(door),
        threadId: decodeURIComponent(id),
      });
      if (ref === null) return;
      const task = new URLSearchParams(search).get("task");
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(ref),
        search: task === null ? work : { ...work, task },
      });
    }
  };
}
