/**
 * What each conversation's list last drew of the cards that wait on the person (`rowCardAnchors`):
 * their anchors in the rows' order, and the title of its work left with no Draft yet. Its list
 * publishes it while shown; the indicator above the composer reads it.
 */
import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { rowCardAnchors } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";

interface DrawnCards {
  /** The anchors, one per line. */
  readonly anchors: string;
  /** The request that began the work left with no Draft yet, once the Mate stopped on it. */
  readonly left: string | null;
}

const useDrawn = create<{ readonly byThread: Readonly<Record<string, DrawnCards>> }>()(() => ({
  byThread: {},
}));

/** The list's side: publishes what its rows draw while it is the one shown. */
export function usePublishConversationCards(
  threadKey: string,
  rows: ReadonlyArray<MessagesTimelineRow>,
  shown: boolean,
): void {
  const anchors = useMemo(() => rows.flatMap(rowCardAnchors).join("\n"), [rows]);
  const draftless = rows.findLast((row) => row.kind === "draftless-work");
  const left = draftless === undefined || draftless.running ? null : draftless.title;
  useEffect(() => {
    if (!shown) return;
    useDrawn.setState(({ byThread }) => {
      const held = byThread[threadKey];
      if (held?.anchors === anchors && held.left === left) return { byThread };
      return { byThread: { ...byThread, [threadKey]: { anchors, left } } };
    });
  }, [anchors, left, shown, threadKey]);
}

/** The conversation's waiting cards' anchors in its order, and its work left with no Draft yet. */
export function useConversationCards(threadKey: string): {
  readonly anchors: ReadonlyArray<string>;
  readonly left: string | null;
} {
  const anchors = useDrawn((state) => state.byThread[threadKey]?.anchors ?? "");
  const left = useDrawn((state) => state.byThread[threadKey]?.left ?? null);
  return useMemo(
    () => ({ anchors: anchors === "" ? [] : anchors.split("\n"), left }),
    [anchors, left],
  );
}
