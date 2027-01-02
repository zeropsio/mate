/**
 * The way off the Board, its press in the app bar let go: back to the page it was opened from, past every page of its own (Task
 * sources and its forms) the reader opened on it since. Each address of the Board holds how many of
 * its own pages lie under it (`boardDepth`), so a reload, Back and Forward keep the count. Opened
 * from a link, with no page of the app before it, it goes to the project's page.
 */
import { useRouter } from "@tanstack/react-router";

declare module "@tanstack/react-router" {
  interface HistoryState {
    boardDepth?: number | undefined;
  }
}

/** How far back the page before the Board lies; `null`: none of the app's. */
export function boardCloseSteps(at: {
  readonly index: number;
  readonly depth: number | undefined;
}): number | null {
  const steps = (at.depth ?? 0) + 1;
  return at.index >= steps ? steps : null;
}

export function useCloseBoard(groupId: string | null): () => void {
  const router = useRouter();
  return () => {
    const { __TSR_index: index, boardDepth: depth } = router.history.location.state;
    const steps = boardCloseSteps({ index, depth });
    if (steps !== null) router.history.go(-steps);
    else if (groupId !== null)
      void router.navigate({ to: "/group/$groupId/settings", params: { groupId } });
  };
}
