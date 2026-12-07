/**
 * The way from the indicator above the composer, or a Needs you row, to an ask's card in the
 * conversation: the press names the ask and which conversation row holds its card, the conversation
 * scrolls that row into view, brings the whole card clear of the composer's band and the way back to
 * the end, rings it and puts focus in it. A row in turns the conversation has not read yet is read
 * back to, a page at a time; a card in none of its turns goes to its place of its own where it has
 * one (a work's sheet), and is otherwise said to be gone. Each card reports where it stands against
 * the view, so the indicator points the way.
 */
import type { CardSide } from "@t3tools/client-runtime/zerops/work/waitingCards";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { watchIntersections } from "~/lib/restingIntersections";
import type { ConversationAsk } from "../chat/conversationCards.logic";
import type { MessagesTimelineRow } from "../chat/MessagesTimeline.logic";
import { revealStep } from "./askReveal.logic";

interface AskRevealTarget {
  readonly askId: string;
  /** Whether a conversation row holds the ask's card; the last row that does is the one shown. */
  readonly holds: (row: MessagesTimelineRow) => boolean;
  /**
   * The conversation that holds the card (`scopedThreadKey`), where the press opens it first: only
   * its list takes the reveal, once placed. Without one, the list shown takes it.
   */
  readonly conversation?: string | undefined;
  /** Where the card is when no turn of the conversation holds it: its work's sheet. */
  readonly elsewhere?: (() => void) | undefined;
  /** The conversation is known to hold the card (its Work row names it): it is read back to. */
  readonly known?: boolean | undefined;
}

const useReveal = create<{ readonly target: AskRevealTarget | null }>()(() => ({ target: null }));

/** Asks the conversation to show an ask's card; a second press asks again. */
export function showAskInConversation(target: AskRevealTarget): void {
  useReveal.setState({ target: { ...target } });
}

/** How long a page of earlier turns asked for may take before the reveal says it did not come. */
const EARLIER_PAGE_DEADLINE_MS = 20_000;

/** A reveal a list holds, and the page of earlier turns it asked for: where the read turns began
 * then, when, and whether it was seen on its way since. */
interface HeldReveal {
  readonly target: AskRevealTarget;
  asked: { readonly from: string; readonly at: number; seenLoading: boolean } | null;
}

/** The conversation's earlier turns, as its list reads them (`MessagesTimeline`'s `loadEarlier`). */
interface EarlierTurns {
  readonly loading: boolean;
  /** Where the read turns begin; absent where the source does not say. */
  readonly from?: string | undefined;
  readonly onLoadEarlier: () => void;
}

/**
 * How the conversation's list brings a row in (`MessagesTimeline`'s `revealRow`), and stops
 * following its end: a glide to its `head` (a task's card heads its row), a glide to its `foot`
 * standing clear over the composer (a card that waits ends its row), a `jump` at once to just
 * short of that for a row the list has not drawn (where it stands is known only once drawn, and
 * the card glides the rest: `ARRIVAL_GLIDE`), or none, the card whole in view `here`.
 */
export type RowReveal = "head" | "foot" | "jump" | "here";

/**
 * The conversation's side: the row that holds the asked card brought in by `scrollTo` (the list's
 * own way, so it stops following its end), then the card brought whole into view, rung and focus
 * in its first control. A row the list does not hold yet is read back to through its earlier turns,
 * its sheet where none of them holds it (`revealStep`). Only the list shown takes a reveal, and one naming a conversation only that
 * conversation's once it is placed; one it holds when it stops showing ends there.
 */
export function useAskReveal(
  rows: ReadonlyArray<MessagesTimelineRow>,
  scrollTo: (index: number, way: RowReveal) => Promise<void> | undefined,
  earlier: EarlierTurns | null,
  list: { readonly shown: boolean; readonly placed: boolean; readonly conversation: string },
): void {
  const { shown, placed, conversation } = list;
  const target = useReveal((state) => state.target);
  // The reveal this list holds, and the page of earlier turns it asked for.
  const held = useRef<HeldReveal | null>(null);
  const [woke, setDeadline] = useDeadline();
  const loading = earlier?.loading === true;
  // Where the read turns begin: a page that came moved it (the row count, where the source says
  // nothing of it).
  const from = earlier === null ? null : (earlier.from ?? `rows:${String(rows.length)}`);
  const onLoadEarlier = earlier?.onLoadEarlier;
  useEffect(() => {
    if (target === null || !shown) return;
    if (target.conversation !== undefined && (target.conversation !== conversation || !placed))
      return;
    const before = held.current;
    const mine: HeldReveal = before?.target === target ? before : { target, asked: null };
    held.current = mine;
    if (mine.asked !== null && loading) mine.asked.seenLoading = true;
    const next = revealStep({
      index: rows.findLastIndex(target.holds),
      earlier: from === null ? null : { from, loading },
      asked: mine.asked,
      elsewhere: target.elsewhere !== undefined,
      known: target.known === true,
    });
    // A page asked for that has not come by its deadline did not come.
    const overdue = mine.asked !== null && woke >= mine.asked.at + EARLIER_PAGE_DEADLINE_MS;
    const step = next.kind === "wait" && overdue ? ({ kind: "unread" } as const) : next;
    const settle = () => {
      held.current = null;
      if (useReveal.getState().target === target) useReveal.setState({ target: null });
    };
    switch (step.kind) {
      case "show": {
        settle();
        void revealCard(scrollTo, step.index, rows[step.index]?.id, target.askId);
        return;
      }
      case "elsewhere":
        settle();
        target.elsewhere?.();
        return;
      case "gone":
        settle();
        return;
      case "unread":
        settle();
        target.elsewhere?.();
        return;
      case "read-earlier":
        mine.asked = { from: from ?? "", at: performance.now(), seenLoading: false };
        setDeadline(EARLIER_PAGE_DEADLINE_MS);
        onLoadEarlier?.();
        return;
      case "wait":
        return;
    }
  }, [
    conversation,
    from,
    loading,
    onLoadEarlier,
    placed,
    rows,
    scrollTo,
    setDeadline,
    shown,
    target,
    woke,
  ]);
  // A list that stops showing ends the reveal it holds.
  useEffect(() => {
    if (!shown) return;
    return () => {
      const mine = held.current;
      held.current = null;
      if (mine === null) return;
      if (useReveal.getState().target === mine.target) useReveal.setState({ target: null });
    };
  }, [shown]);
}

/** When a deadline set last went off (`performance.now()`), and the setter: one at a time. */
function useDeadline(): readonly [number, (ms: number) => void] {
  const [woke, setWoke] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const set = useCallback((ms: number) => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      setWoke(performance.now());
    }, ms);
  }, []);
  return [woke, set] as const;
}

/** How long a row the list jumped to may take to draw its card before the reveal ends unrung. */
const CARD_DRAWN_MS = 1_000;

/**
 * One way to the card: the view glides to a row the list has drawn, or jumps near one it has not
 * and glides the rest once the card is drawn, and stays where the card shows whole; it ends with
 * the card whole in view.
 */
async function revealCard(
  scrollTo: (index: number, way: RowReveal) => Promise<void> | undefined,
  index: number,
  rowId: string | undefined,
  askId: string,
): Promise<void> {
  if (rowId === undefined) return;
  const drawn = cardIn(rowId, askId);
  await scrollTo(index, drawn === null ? "jump" : wholeInView(drawn) ? "here" : "foot");
  const card = drawn?.isConnected === true ? drawn : await cardDrawn(rowId, askId);
  if (card !== null) ringAsk(card, drawn === null ? "end" : "nearest");
}

/** The asked card in its row as drawn, else the row's first card. */
function cardIn(rowId: string, askId: string): HTMLElement | null {
  const row = document.querySelector<HTMLElement>(`[data-timeline-row-id="${CSS.escape(rowId)}"]`);
  return (
    row?.querySelector<HTMLElement>(
      `[data-ask-density="full"][data-ask-id="${CSS.escape(askId)}"]`,
    ) ??
    row?.querySelector<HTMLElement>('[data-ask-density="full"]') ??
    null
  );
}

/**
 * The card once its row draws it: watched in the page's mutations, until `CARD_DRAWN_MS` passed
 * (a row the list never drew: nothing to ring).
 */
function cardDrawn(rowId: string, askId: string): Promise<HTMLElement | null> {
  const found = cardIn(rowId, askId);
  if (found !== null) return Promise.resolve(found);
  return new Promise((resolve) => {
    const done = (card: HTMLElement | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(card);
    };
    const observer = new MutationObserver(() => {
      const card = cardIn(rowId, askId);
      if (card !== null) done(card);
    });
    const timer = setTimeout(() => done(null), CARD_DRAWN_MS);
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

/**
 * An ask brought whole into view (`bringWhole`), rung once (`data-zerops-flash`), and focus in what
 * it asks with.
 */
function ringAsk(ask: HTMLElement, block: "nearest" | "end"): void {
  bringWhole(ask, prefersReducedMotion() ? "auto" : "smooth", block);
  // The ring stands on what a person sees as the card: an ask's own card, or the card a sighted
  // wrapper holds (`SightedCard`), which would paint over a ring drawn on the wrapper.
  const held = ask.hasAttribute("data-ask-kind") ? null : ask.firstElementChild;
  const rung = held instanceof HTMLElement ? held : ask;
  rung.removeAttribute("data-zerops-flash");
  // Read, so a second press rings again.
  void rung.offsetWidth;
  rung.setAttribute("data-zerops-flash", "");
  rung.addEventListener("animationend", () => rung.removeAttribute("data-zerops-flash"), {
    once: true,
  });
  const control = ask.querySelector<HTMLElement>(
    "input:not(:disabled), textarea:not(:disabled), button:not(:disabled):not([data-pending-user-input-toggle])",
  );
  if (control === null) return;
  control.focus({ preventScroll: true });
  keepFocus(control);
}

/** The way back to the end's room over the composer's band, where it stands (`ScrollToEndButton`). */
export const WAY_BACK_ROOM = 52;
/**
 * How far short of its card's place a jump lands, on the side it came from, for the card to glide
 * the rest: the jump and the glide read as one arrival.
 */
export const ARRIVAL_GLIDE = 96;
/** The room a row scrolled to keeps under the conversation's top (`MessagesTimeline`'s `viewOffset`). */
const TOP_ROOM = 24;

/** The nearest ancestor that scrolls the node vertically: the conversation's list. */
function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let at = node.parentElement; at !== null; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if ((overflowY === "auto" || overflowY === "scroll") && at.scrollHeight > at.clientHeight)
      return at;
  }
  return null;
}

/**
 * The room a card shows in, in the window's terms: from under the view's top to over the
 * composer, its band (the indicator) and the way back to the end; and how far the view runs on
 * under that floor.
 */
function roomOf(ask: HTMLElement): {
  readonly top: number;
  readonly floor: number;
  readonly under: number;
} {
  const window = ask.ownerDocument.defaultView;
  const covered = coveredBelow(ask);
  const box = scrollerOf(ask)?.getBoundingClientRect() ?? {
    top: 0,
    bottom: window?.innerHeight ?? 0,
  };
  // The composer covers the window's foot; the list may end above it, or run under it.
  const floor = (window?.innerHeight ?? box.bottom) - covered - (covered > 0 ? WAY_BACK_ROOM : 0);
  return { top: box.top + TOP_ROOM, floor, under: Math.max(0, Math.round(box.bottom - floor)) };
}

/** Whether the card shows whole in the view's room, to a pixel (a card brought there rests on its edge). */
function wholeInView(ask: HTMLElement): boolean {
  const { top, floor } = roomOf(ask);
  const card = ask.getBoundingClientRect();
  return card.top >= top - 1 && card.bottom <= floor + 1;
}

/**
 * A card brought whole into the view's room (`roomOf`): by the least way (`nearest`), or to its
 * foot's place over the composer (`end`: the rest of a jump's way). A card taller than the room
 * shows from its head.
 */
function bringWhole(ask: HTMLElement, behavior: ScrollBehavior, block: "nearest" | "end"): void {
  const { top, floor, under } = roomOf(ask);
  ask.style.scrollMargin = `${String(TOP_ROOM)}px 0 ${String(under)}px`;
  const tall = ask.getBoundingClientRect().height > floor - top;
  ask.scrollIntoView({ block: tall ? "start" : block, behavior });
}

/** How long a focus the reveal gave is kept from the list's own reordering. */
const KEEP_FOCUS_MS = 3_000;

/**
 * Once the conversation's list stops moving it puts its rows' nodes back in reading order
 * (LegendList's DOM sort, 500 ms after its last placement), and a moved node loses its focus to
 * nothing: focus lost that way goes back, until the person does anything or a moment passed.
 */
function keepFocus(control: HTMLElement): void {
  const view = control.ownerDocument.defaultView;
  if (view === null) return;
  const stop = () => {
    control.removeEventListener("focusout", lost);
    view.removeEventListener("pointerdown", stop, true);
    view.removeEventListener("keydown", stop, true);
    view.clearTimeout(timer);
  };
  const lost = (event: FocusEvent) => {
    if (event.relatedTarget !== null) return stop();
    view.requestAnimationFrame(() => {
      if (control.isConnected && control.ownerDocument.activeElement === control.ownerDocument.body)
        control.focus({ preventScroll: true });
    });
  };
  const timer = view.setTimeout(stop, KEEP_FOCUS_MS);
  control.addEventListener("focusout", lost);
  view.addEventListener("pointerdown", stop, true);
  view.addEventListener("keydown", stop, true);
}

/**
 * Where each ask's card was last seen against the conversation's view. A card that leaves the
 * page (its row unloaded, the conversation closed) keeps the side it left by; one that left from
 * the view is forgotten.
 */
const useOnScreen = create<{ readonly cards: Readonly<Record<string, CardSide>> }>()(() => ({
  cards: {},
}));

const setOnScreen = (askId: string, side: CardSide | null) =>
  useOnScreen.setState(({ cards }) => {
    if (side === null) {
      if (cards[askId] !== "here") return { cards };
      const { [askId]: _gone, ...rest } = cards;
      return { cards: rest };
    }
    return cards[askId] === side ? { cards } : { cards: { ...cards, [askId]: side } };
  });

/**
 * Which of these cards are in view in the conversation. A card scrolled away, or not drawn (its
 * row unloaded or set aside by the list), is not.
 */
export function useAskCardsInView(askIds: ReadonlyArray<string>): ReadonlySet<string> {
  // A string selects stably: the set is made again only when what is in view changed.
  const key = useOnScreen((state) =>
    askIds.filter((askId) => state.cards[askId] === "here").join("\n"),
  );
  return useMemo(() => new Set(key === "" ? [] : key.split("\n")), [key]);
}

/** Where each of these cards was last seen, by its id; a card never seen is absent. */
export function useAskCardSides(askIds: ReadonlyArray<string>): Readonly<Record<string, CardSide>> {
  // A string selects stably: the record is made again only when a side changed.
  const key = useOnScreen((state) =>
    askIds
      .flatMap((askId) => {
        const side = state.cards[askId];
        return side === undefined ? [] : [`${askId}\t${side}`];
      })
      .join("\n"),
  );
  return useMemo(
    () =>
      Object.fromEntries(
        key === "" ? [] : key.split("\n").map((line) => line.split("\t") as [string, CardSide]),
      ),
    [key],
  );
}

/**
 * A change's work card in the conversation, as what reads where it stands names it: the indicator
 * above the composer counts it while it waits.
 */
export function changeCardId(change: {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
}): string {
  return `change:${change.groupId}/${change.repository}#${String(change.number)}`;
}

/**
 * Where a card stands against the view: in it while at least half of the card, or half of the
 * view, shows; otherwise on the side its middle is on.
 */
function sideOf(entry: IntersectionObserverEntry): CardSide {
  const view = entry.rootBounds ?? { top: 0, height: window.innerHeight };
  const card = entry.boundingClientRect;
  const shown = entry.intersectionRect.height;
  if (entry.isIntersecting && (entry.intersectionRatio >= 0.5 || shown >= view.height / 2))
    return "here";
  return card.top + card.height / 2 < view.top + view.height / 2 ? "above" : "below";
}

/**
 * The band kept clear at a Mate conversation's end, over its composer: the indicator's pill and
 * its gap. The conversation's last card scrolls above it; a card in it stands under the pill.
 */
export const CONVERSATION_END_BAND = 52;

/**
 * How much of the window's bottom the conversation's composer and the band over it cover: what
 * stands there is not in view. Nothing where the page has no composer (a harness's page).
 */
function coveredBelow(node: HTMLElement): number {
  const composer = node.ownerDocument.querySelector("[data-footer-composer]");
  const window = node.ownerDocument.defaultView;
  if (composer === null || window === null) return 0;
  const floor = composer.getBoundingClientRect().top - CONVERSATION_END_BAND;
  return Math.max(0, Math.round(window.innerHeight - floor));
}

/**
 * The card's side: a ref that reports where the card stands against the view, the part of the
 * window above the composer and its band. A card just drawn counts as out of view until it is
 * measured, so nothing is lit for a card drawn out of sight.
 */
export function useReportAskOnScreen(askId: string) {
  const sighted = use(AskCardSighted);
  return useCallback(
    (node: HTMLElement | null) => {
      if (node === null || !sighted) return;
      const observer = watchIntersections(
        (entries) => {
          const entry = entries.at(-1);
          if (entry !== undefined) setOnScreen(askId, sideOf(entry));
        },
        {
          threshold: [0, 0.25, 0.5, 1],
          rootMargin: `0px 0px -${String(coveredBelow(node))}px 0px`,
        },
      );
      if (observer === undefined) return () => setOnScreen(askId, null);
      observer.observe(node);
      return () => {
        observer.disconnect();
        setOnScreen(askId, null);
      };
    },
    [askId, sighted],
  );
}

/**
 * Whether the cards drawn here are the conversation's own, whose place against the view the
 * indicator reads: a copy drawn elsewhere (the MCP tab's proposals) says nothing of it.
 */
export const AskCardSighted = createContext(true);

/**
 * What each conversation's watches and cards hold open for the person where only they know it
 * waits (a connection HQ shows no remote for, a server not added yet), in the order offered: the
 * indicator counts each. A card offers its ask while it waits on the person and takes it back once
 * settled; a card scrolled out of the list keeps its offer.
 */
const useOffered = create<{
  readonly byThread: Readonly<Record<string, ReadonlyArray<ConversationAsk>>>;
}>()(() => ({ byThread: {} }));

/** Offers an ask, or says it anew in the place it already holds. */
export function offerAsk(threadKey: string, ask: ConversationAsk): void {
  useOffered.setState(({ byThread }) => {
    const held = byThread[threadKey] ?? [];
    const at = held.findIndex((each) => each.key === ask.key);
    if (at >= 0 && sameAsk(held[at]!, ask)) return { byThread };
    return {
      byThread: {
        ...byThread,
        [threadKey]:
          at < 0 ? [...held, ask] : held.map((each, index) => (index === at ? ask : each)),
      },
    };
  });
}

const sameAsk = (left: ConversationAsk, right: ConversationAsk) =>
  left.anchor === right.anchor &&
  left.title === right.title &&
  left.need === right.need &&
  left.since === right.since;

export function withdrawAsk(threadKey: string, key: string): void {
  useOffered.setState(({ byThread }) => {
    const held = byThread[threadKey];
    if (held === undefined || !held.some((each) => each.key === key)) return { byThread };
    return { byThread: { ...byThread, [threadKey]: held.filter((each) => each.key !== key) } };
  });
}

const NONE_OFFERED: ReadonlyArray<ConversationAsk> = [];

/** Everything a conversation's watches and cards hold open for the person. */
export function useOfferedAsks(threadKey: string | null): ReadonlyArray<ConversationAsk> {
  return useOffered((state) =>
    threadKey === null ? NONE_OFFERED : (state.byThread[threadKey] ?? NONE_OFFERED),
  );
}
