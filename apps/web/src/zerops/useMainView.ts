import { useAtomValue } from "@effect/atom-react";
import { useLocation, useMatch, useNavigate, useParams } from "@tanstack/react-router";

import { useComposerDraftStore } from "../composerDraftStore";
import { buildThreadRouteParams, resolveThreadRouteTarget } from "../threadRoutes";
import {
  boardSearch,
  chatKey,
  mainViewSwitch,
  type MainView,
  type WorkSearch,
} from "./mainViewSwitch";
import { menuTreeAtom } from "./menuRows";
import { projectBoardLocation } from "./projectBoardLocation";
import { useOpenMate } from "./useOpenMate";
import { useKnownMate } from "./useZeropsMates";

export function useMainView() {
  const groupId = useMatch({
    from: "/_chat/group/$groupId/board",
    shouldThrow: false,
    select: (match) => match.params.groupId,
  });
  const onBoard = groupId !== undefined;
  const thread = useParams({
    strict: false,
    select: resolveThreadRouteTarget,
  });
  const search = useLocation({
    select: (location) => boardSearch(location.search),
    structuralSharing: true,
  });
  const draftEnvironmentId = useComposerDraftStore((store) =>
    thread?.kind === "draft" ? store.getDraftSession(thread.draftId)?.environmentId : undefined,
  );
  const mate = useKnownMate(
    thread?.kind === "server" ? thread.threadRef.environmentId : (draftEnvironmentId ?? null),
  );
  const appId = onBoard ? groupId : mate?.chief !== true ? mate?.groupId : undefined;
  const menuTarget = useAtomValue(menuTreeAtom, ({ groups }) =>
    onBoard
      ? (groups
          .find((group) => group.id === appId)
          ?.members.find(
            (member) =>
              member.kind === "mate" && member.projectId !== null && member.visibility === "open",
          )?.projectId ?? undefined)
      : undefined,
  );
  const navigate = useNavigate();
  const openMate = useOpenMate();
  if (appId === undefined || (!onBoard && thread === null)) return null;
  const view: MainView = onBoard ? "board" : "chat";
  const next = mainViewSwitch({
    view,
    chat: onBoard ? search.chat : thread === null ? undefined : chatKey(thread),
    menuTarget,
    work: search.work,
  });
  return {
    appId,
    view,
    canSwitch: next !== null,
    open: (target: MainView) => {
      if (next === null || next.view !== target) return;
      const work: WorkSearch =
        next.work === undefined ? {} : { work: next.work, workApp: search.workApp ?? appId };
      if (next.view === "board") {
        void navigate({
          ...projectBoardLocation(appId),
          search: { ...(next.chat === undefined ? {} : { chat: next.chat }), ...work },
        });
      } else if ("mate" in next) {
        openMate({ projectId: next.mate }, undefined, work);
      } else if (next.conversation.kind === "draft") {
        void navigate({
          to: "/draft/$draftId",
          params: { draftId: next.conversation.draftId },
          search: work,
        });
      } else {
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(next.conversation.threadRef),
          search: work,
        });
      }
    },
  };
}
