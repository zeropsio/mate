/**
 * The vault values a conversation waits on the reader for, for the pointer over its foot: what its
 * list last drew of the cards that may wait (`drawnCards`), in the rows' order, published by the
 * list while shown; what waits, read from the engine's open vault asks (`waitingPointer`); and the
 * way to one, shown as any ask is shown and rung in the attention ink.
 */
import type { LegendListRef } from "@legendapp/list/react";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { type RefObject, useCallback, useEffect, useMemo, useState } from "react";
import { create } from "zustand";

import { watchIntersections } from "../../lib/restingIntersections";
import { useThreadDetail } from "../../state/entities";
import { showAskInConversation } from "../ask/askReveal";
import { rowCardAnchors } from "./conversationCards.logic";
import type { DrawnWork } from "./drawnWork";
import { vaultAskRecords, vaultAskRecordsKey } from "./runResultFacts";
import type { MessagesTimelineRow } from "./timelineRows/row";
import {
  type CardSide,
  type DrawnCard,
  drawnCards,
  openVaultAsks,
  type PointedCard,
  pointerWay,
  type PointerWay,
  type WaitingCard,
  waitingPointer,
} from "./waitingPointer.logic";

/** The cards as one string, by conversation: a list drawn anew with the same cards writes nothing. */
const useDrawn = create<{ readonly byThread: Readonly<Record<string, string>> }>()(() => ({
  byThread: {},
}));

const NO_CARDS: ReadonlyArray<DrawnCard> = [];

/**
 * The list's side: publishes what its rows draw while it is the one shown. Answers with the cards
 * each row draws, a value's by the engine's record of its ask (`rowCardAnchors`), for a reveal.
 */
export function usePublishConversationCards(
  threadKey: string,
  rows: ReadonlyArray<MessagesTimelineRow>,
  drawnWork: DrawnWork | undefined,
  shown: boolean,
): (row: MessagesTimelineRow) => ReadonlyArray<string> {
  const thread = useMemo(() => parseScopedThreadKey(threadKey), [threadKey]);
  const recorded = useThreadDetail(thread, vaultAskRecordsKey);
  const asks = useMemo(() => vaultAskRecords(recorded), [recorded]);
  const cards = useMemo(() => JSON.stringify(drawnCards(rows, asks)), [rows, asks]);
  useEffect(() => {
    if (!shown) return;
    useDrawn.setState(({ byThread }) =>
      byThread[threadKey] === cards
        ? { byThread }
        : { byThread: { ...byThread, [threadKey]: cards } },
    );
  }, [cards, shown, threadKey]);
  return useCallback((row) => rowCardAnchors(row, drawnWork, asks), [asks, drawnWork]);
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
 * The vault values here that wait on the reader, top to bottom (`waitingPointer`): none for a
 * reader who does not answer here (one watching someone else's Mate, or reading a colleague's).
 */
export function useWaitingCards(input: {
  /** The conversation (`scopedThreadKey`), as its list publishes its cards. */
  readonly threadKey: string;
  /** The conversation's activities, where the engine's asks stand. */
  readonly activities: ReadonlyArray<OrchestrationThreadActivity>;
  /** The reader answers this conversation's asks: it is theirs to write in. */
  readonly answers: boolean;
}): ReadonlyArray<WaitingCard> {
  const { threadKey, activities, answers } = input;
  const drawn = useConversationCards(threadKey);
  // As one string, so a streaming conversation's new activities draw nothing until an ask changes.
  const asked = useMemo(
    () => JSON.stringify(openVaultAsks(answers ? activities : NO_ACTIVITIES)),
    [activities, answers],
  );
  const asks = useMemo(() => JSON.parse(asked) as ReturnType<typeof openVaultAsks>, [asked]);
  return useMemo(() => waitingPointer({ asks, drawn }), [asks, drawn]);
}

/** Shows a waiting value's card in its conversation, read back to where it stands earlier, rung in the attention ink. */
export function showWaitingCard(card: PointedCard, threadKey: string): void {
  showAskInConversation({
    askId: card.askId,
    holds: (row, anchorsOf) => anchorsOf(row).includes(card.askId),
    conversation: threadKey,
    known: true,
    attention: true,
  });
}

/** Where a card's row stands against the rows the list holds, read from the list itself. */
interface RowPlace {
  readonly index: number | null | undefined;
  readonly rendered: { readonly start: number; readonly end: number } | null;
}

const UNPLACED: RowPlace = { index: undefined, rendered: null };

/** The card's row against the rows the list holds now (`pointerWay`). */
function rowPlace(list: LegendListRef | null, row: string | null): RowPlace {
  if (row === null) return { index: null, rendered: null };
  const state = list?.getState();
  if (state === undefined) return UNPLACED;
  return {
    index: state.indexByKey(row),
    rendered: { start: state.startBuffered, end: state.endBuffered },
  };
}

/** How much of a card in view counts as all of it: a browser rounds a whole one to a shade less. */
const WHOLE_IN_VIEW = 0.98;

/**
 * Which way the card the pointer leads to lies (`pointerWay`), and where it was seen last. Its element, while the list holds
 * it, is watched crossing the view (`watchIntersections` on the list's scroller, the view ending
 * where `bottom` stands over the composer), so nothing runs while it stays on one side. The
 * list's own nodes are watched only for the card's element coming and going, which happens as the
 * list draws rows near the view; a card it does not hold lies by its row against the rows it does,
 * whatever it was last seen doing (a jump carries the view past a card unseen).
 */
export function useCardWay(
  card: WaitingCard | undefined,
  listRef: RefObject<LegendListRef | null>,
  bottom: number,
): { readonly way: PointerWay; readonly seen: CardSide | null } {
  const askId = card?.askId;
  const row = card?.row ?? null;
  const [seen, setSeen] = useState<{ readonly askId: string; readonly side: CardSide } | null>(
    null,
  );
  const [place, setPlace] = useState<RowPlace>(UNPLACED);
  const [last, setLast] = useState<PointerWay>(null);
  useEffect(() => {
    const list = listRef.current;
    const scroller = list?.getScrollableNode() ?? null;
    if (askId === undefined || scroller === null) return;
    // A place equal to the one held draws nothing: the list's nodes change as it streams.
    const placeNow = () =>
      setPlace((held) => {
        const now = rowPlace(list, row);
        return now.index === held.index &&
          now.rendered?.start === held.rendered?.start &&
          now.rendered?.end === held.rendered?.end
          ? held
          : now;
      });
    placeNow();
    const selector = `[data-ask-id="${CSS.escape(askId)}"]`;
    const sight = watchIntersections(
      (entries) => {
        const entry = entries.at(-1);
        if (entry === undefined) return;
        const top = entry.rootBounds?.top ?? 0;
        const side: CardSide = entry.isIntersecting
          ? entry.intersectionRatio >= WHOLE_IN_VIEW
            ? "whole"
            : "here"
          : entry.boundingClientRect.bottom <= top
            ? "above"
            : "below";
        setSeen({ askId, side });
      },
      {
        root: scroller,
        rootMargin: `0px 0px -${String(Math.round(bottom))}px 0px`,
        threshold: [0, WHOLE_IN_VIEW],
      },
    );
    if (sight === undefined) return;
    let watched: Element | null = null;
    const follow = () => {
      if (watched?.isConnected === true) return;
      if (watched !== null) sight.unobserve(watched);
      watched = scroller.querySelector(selector);
      if (watched !== null) {
        sight.observe(watched);
        return;
      }
      setSeen((held) => (held === null ? held : null));
      placeNow();
    };
    follow();
    const drawn = new MutationObserver(follow);
    drawn.observe(scroller, { childList: true, subtree: true });
    return () => {
      drawn.disconnect();
      sight.disconnect();
    };
  }, [askId, bottom, listRef, row]);
  const side = seen !== null && seen.askId === askId ? seen.side : null;
  const way = pointerWay({
    seen: side,
    index: place.index,
    rendered: place.rendered,
    last,
  });
  if (way !== null && way !== last) setLast(way);
  return { way, seen: side };
}
