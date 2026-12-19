/**
 * Opening a Mate's tasks from off its conversation (its card's main preview pop, its own page):
 * the Mate opens as every door opens it (`useOpenMate`), and once its conversation is the one
 * shown, its app bar opens the same tasks panel its own "<Mate>'s tasks" press does. The ask waits
 * here for that bar, which takes it once; a way elsewhere before the bar is drawn drops it, so a
 * later visit opens no panel unasked.
 */
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useCallback } from "react";

import { buildThreadRouteParams } from "../threadRoutes";
import { useOpenMate } from "./useOpenMate";

/** The conversation whose bar is asked to open its tasks, until that bar takes the ask. */
const tasksAskedAtom = Atom.make<string | null>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("mate-tasks-asked"),
);

/** The watch that drops the ask on a way elsewhere; one at a time, the latest press's. */
let dropOnLeave: (() => void) | undefined;

/** Opens a Mate's conversation with its tasks panel open. */
export function useOpenMateTasks(): (mateProjectId: string) => void {
  const openMate = useOpenMate();
  const router = useRouter();
  const ask = useAtomSet(tasksAskedAtom);
  return useCallback(
    (mateProjectId) => {
      openMate({ projectId: mateProjectId }, (conversation) => {
        const key = scopedThreadKey(conversation);
        ask(key);
        const { pathname } = router.buildLocation({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(conversation),
        });
        dropOnLeave?.();
        // Any route settled other than the conversation's ends the ask, whether or not its bar
        // took it first.
        const stop = router.subscribe("onResolved", ({ toLocation }) => {
          if (toLocation.pathname === pathname) return;
          stop();
          if (dropOnLeave === stop) dropOnLeave = undefined;
          ask((asked) => (asked === key ? null : asked));
        });
        dropOnLeave = stop;
      });
    },
    [ask, openMate, router],
  );
}

/** Whether the bar over `conversation` is asked to open its tasks, and how it takes the ask. */
export function useMateTasksAsked(conversation: ScopedThreadRef | null): {
  readonly asked: boolean;
  readonly take: () => void;
} {
  const asked = useAtomValue(tasksAskedAtom);
  const set = useAtomSet(tasksAskedAtom);
  const take = useCallback(() => {
    set(null);
  }, [set]);
  return {
    asked: conversation !== null && asked === scopedThreadKey(conversation),
    take,
  };
}
