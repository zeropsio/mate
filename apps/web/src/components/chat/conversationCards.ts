/**
 * The cards of a conversation that wait on the reader, for the pointer over its foot: what its
 * list last drew of the cards that may wait (`drawnCards`), in the rows' order, published by the
 * list while shown; what waits, read from the engine's open asks and Needs you (`waitingPointer`);
 * and the way to one, shown as any ask is shown and rung in the attention ink.
 */
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { useMateNeedsYou } from "../../zerops/useNeedsYou";
import { showAskInConversation } from "../ask/askReveal";
import { rowCardAnchors } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import {
  type DrawnCard,
  drawnCards,
  openCardAsks,
  type PointedCard,
  waitingPointer,
} from "./waitingPointer.logic";

/** The cards as one string, by conversation: a list drawn anew with the same cards writes nothing. */
const useDrawn = create<{ readonly byThread: Readonly<Record<string, string>> }>()(() => ({
  byThread: {},
}));

const NO_CARDS: ReadonlyArray<DrawnCard> = [];

/** The list's side: publishes what its rows draw while it is the one shown. */
export function usePublishConversationCards(
  threadKey: string,
  rows: ReadonlyArray<MessagesTimelineRow>,
  shown: boolean,
): void {
  const cards = useMemo(() => JSON.stringify(drawnCards(rows)), [rows]);
  useEffect(() => {
    if (!shown) return;
    useDrawn.setState(({ byThread }) =>
      byThread[threadKey] === cards
        ? { byThread }
        : { byThread: { ...byThread, [threadKey]: cards } },
    );
  }, [cards, shown, threadKey]);
}

/** The conversation's drawn cards, top to bottom. */
function useConversationCards(threadKey: string): ReadonlyArray<DrawnCard> {
  const cards = useDrawn((state) => state.byThread[threadKey]);
  return useMemo(
    () => (cards === undefined ? NO_CARDS : (JSON.parse(cards) as ReadonlyArray<DrawnCard>)),
    [cards],
  );
}

const NO_ACTIVITIES: ReadonlyArray<OrchestrationThreadActivity> = [];

/**
 * The cards here that wait on the reader, top to bottom: the engine's open asks of the
 * conversation, only for a reader who answers here, and its Mate's Needs you where the list draws
 * the card.
 */
export function useWaitingCards(input: {
  /** The conversation (`scopedThreadKey`), as its list publishes its cards. */
  readonly threadKey: string;
  /** Its Mate's project, whose Needs you it reads. */
  readonly projectId: string | undefined;
  readonly mateName: string;
  /** The conversation's activities, where the engine's asks stand. */
  readonly activities: ReadonlyArray<OrchestrationThreadActivity>;
  /** The reader answers this conversation's asks: it is theirs to write in. */
  readonly answers: boolean;
}): ReadonlyArray<PointedCard> {
  const { threadKey, projectId, mateName, activities, answers } = input;
  const needs = useMateNeedsYou(projectId).items;
  const drawn = useConversationCards(threadKey);
  // As one string, so a streaming conversation's new activities draw nothing until an ask changes.
  const asked = useMemo(
    () => JSON.stringify(openCardAsks(answers ? activities : NO_ACTIVITIES, mateName)),
    [activities, answers, mateName],
  );
  const asks = useMemo(() => JSON.parse(asked) as ReturnType<typeof openCardAsks>, [asked]);
  return useMemo(() => waitingPointer({ asks, needs, drawn }), [asks, drawn, needs]);
}

/** Shows a waiting card in its conversation, read back to where it stands earlier, rung in the attention ink. */
export function showWaitingCard(card: PointedCard, threadKey: string): void {
  showAskInConversation({
    askId: card.askId,
    holds: (row) => rowCardAnchors(row).includes(card.anchor),
    conversation: threadKey,
    known: true,
    attention: true,
  });
}
