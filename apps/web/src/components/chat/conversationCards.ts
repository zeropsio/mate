/**
 * What each conversation's list last drew of the cards that wait on the person (`rowCardAnchors`):
 * their anchors in the rows' order. Its list publishes it while shown; the indicator above the
 * composer reads it.
 */
import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { rowCardAnchors } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";

/** The anchors, one per line, by conversation. */
const useDrawn = create<{ readonly byThread: Readonly<Record<string, string>> }>()(() => ({
  byThread: {},
}));

/** The list's side: publishes what its rows draw while it is the one shown. */
export function usePublishConversationCards(
  threadKey: string,
  rows: ReadonlyArray<MessagesTimelineRow>,
  shown: boolean,
): void {
  const anchors = useMemo(() => rows.flatMap(rowCardAnchors).join("\n"), [rows]);
  useEffect(() => {
    if (!shown) return;
    useDrawn.setState(({ byThread }) =>
      byThread[threadKey] === anchors
        ? { byThread }
        : { byThread: { ...byThread, [threadKey]: anchors } },
    );
  }, [anchors, shown, threadKey]);
}

/** The conversation's waiting cards' anchors in its order. */
export function useConversationCards(threadKey: string): {
  readonly anchors: ReadonlyArray<string>;
} {
  const anchors = useDrawn((state) => state.byThread[threadKey] ?? "");
  return useMemo(() => ({ anchors: anchors === "" ? [] : anchors.split("\n") }), [anchors]);
}
