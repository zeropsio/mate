/**
 * The way from a Needs you row to an ask's card in the conversation: the press names the ask and
 * which conversation row holds its card, the conversation scrolls that row into view, brings the
 * whole card clear of the composer and the way back to the end, rings it and puts focus in it. A
 * row in turns the conversation has not read yet is read back to, a page at a time; a card in none
 * of its turns goes to its place of its own where it has one (a work's sheet), and is otherwise
 * said to be gone.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import type { MessagesTimelineRow } from "../chat/MessagesTimeline.logic";
import { useDraftHolder } from "../chat/draftHolder";
import type { LeftChange } from "../chat/drawnWork";
import { revealStep } from "./askReveal.logic";

interface AskRevealTarget {
  readonly askId: string;
  /**
   * Whether a conversation row holds the ask's card; the last row that does is the one shown. The
   * list hands the cards each row draws as its rows place them (`rowCardAnchors`, a Draft's head
   * included).
   */
  readonly holds: (
    row: MessagesTimelineRow,
    anchorsOf: (row: MessagesTimelineRow) => ReadonlyArray<string>,
  ) => boolean;
  /**
   * The conversation that holds the card (`scopedThreadKey`), where the press opens it first: only
   * its list takes the reveal, once placed. Without one, the list shown takes it.
   */
  readonly conversation?: string | undefined;
  /** Where the card is when no turn of the conversation holds it: its work's sheet. */
  readonly elsewhere?: (() => void) | undefined;
  /** The conversation is known to hold the card (its Work row names it): it is read back to. */
  readonly known?: boolean | undefined;
  /**
   * The Draft whose card it is (`pressDraft`): in the conversation where a run of it left the Draft,
   * waiting there only while its own Work verdict is read; else in the conversation HQ's Work row of
   * it names (`useDraftHolder`), where that one opens; else its sheet, at once.
   */
  readonly draft?: { readonly appId: string; readonly number: number } | undefined;
  /**
   * The card is rung in the attention ink: it waits on the person, and the pointer over the
   * conversation's foot led here. Otherwise in the focus ring's.
   */
  readonly attention?: true | undefined;
}

const useReveal = create<{ readonly target: AskRevealTarget | null }>()(() => ({ target: null }));

/** How long a page of earlier turns asked for may take before the reveal says it did not come. */
const EARLIER_PAGE_DEADLINE_MS = 20_000;

/** The reveals a list took up (`useAskReveal`): one no list took ends at its deadline. */
const taken = new WeakSet<AskRevealTarget>();

/** The deadline of the newest press no list has taken up yet. */
let untaken: ReturnType<typeof setTimeout> | null = null;

/**
 * Asks the conversation to show an ask's card; a second press asks again. A press no list took up
 * within the deadline (its conversation never placed, or never opened) ends then, whatever is
 * drawn meanwhile; a list that took it keeps its own deadlines for the pages it reads.
 */
export function showAskInConversation(target: AskRevealTarget): void {
  const press = { ...target };
  useReveal.setState({ target: press });
  if (untaken !== null) clearTimeout(untaken);
  untaken = setTimeout(() => {
    untaken = null;
    if (useReveal.getState().target === press && !taken.has(press))
      useReveal.setState({ target: null });
  }, EARLIER_PAGE_DEADLINE_MS);
}

/**
 * Where the conversation pane opens a conversation (`KeptTimelines`): a press aimed at another
 * conversation ends as the pane opens one, or mounts on one, other than it. A later return to the
 * conversation it was aimed at never acts on it.
 */
export function useRevealPane(open: string): void {
  // The conversation the pane last opened; none before it mounts, so mounting compares too.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (opened.current === open) return;
    opened.current = open;
    const aimed = useReveal.getState().target?.conversation;
    if (aimed !== undefined && aimed !== open) useReveal.setState({ target: null });
  }, [open]);
}

/** A reveal a list holds, and the page of earlier turns it asked for: where the read turns began
 * then, when, and whether it was seen on its way since. */
interface HeldReveal {
  readonly target: AskRevealTarget;
  asked: { readonly from: string; readonly at: number; seenLoading: boolean } | null;
  /** When it began to wait for the pressed Draft's Work verdict; `null` before. */
  waitedForVerdict: number | null;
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
  list: {
    readonly shown: boolean;
    readonly placed: boolean;
    readonly conversation: string;
    /** The cards each row draws (`rowCardAnchors` with where its runs' changes are drawn). */
    readonly anchorsOf: (row: MessagesTimelineRow) => ReadonlyArray<string>;
    /** The changes its runs left, and whether each one's verdict is still read (`useDrawnWork`). */
    readonly left: ReadonlyArray<LeftChange>;
  },
): void {
  const { shown, placed, conversation, anchorsOf, left } = list;
  const target = useReveal((state) => state.target);
  const holding = useDraftHolder(target?.draft ?? null, conversation);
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
    // A reveal settled or replaced since this list last drew (the person went on) is not this one.
    if (useReveal.getState().target !== target) return;
    if (target.conversation !== undefined && (target.conversation !== conversation || !placed))
      return;
    taken.add(target);
    const before = held.current;
    const mine: HeldReveal =
      before?.target === target ? before : { target, asked: null, waitedForVerdict: null };
    held.current = mine;
    if (mine.asked !== null && loading) mine.asked.seenLoading = true;
    const { draft } = target;
    const leftHere =
      draft === undefined
        ? undefined
        : left.find(({ appId, number }) => appId === draft.appId && number === draft.number);
    const next = revealStep({
      index: rows.findLastIndex((row) => target.holds(row, anchorsOf)),
      earlier: from === null ? null : { from, loading },
      asked: mine.asked,
      elsewhere: target.elsewhere !== undefined,
      known: target.known === true,
      draft:
        draft === undefined
          ? undefined
          : {
              left: leftHere !== undefined,
              unread: leftHere?.unread === true,
              holder: holding.holder,
            },
    });
    // The pressed Draft's verdict is waited for under the same deadline as a page.
    if (next.kind === "wait" && draft !== undefined && mine.waitedForVerdict === null) {
      mine.waitedForVerdict = performance.now();
      setDeadline(EARLIER_PAGE_DEADLINE_MS);
    }
    // A page asked for, or a verdict, that has not come by its deadline did not.
    const overdue = [mine.asked?.at ?? null, mine.waitedForVerdict].some(
      (at) => at !== null && woke >= at + EARLIER_PAGE_DEADLINE_MS,
    );
    const step = next.kind === "wait" && overdue ? ({ kind: "unread" } as const) : next;
    const settle = () => {
      held.current = null;
      if (useReveal.getState().target === target) useReveal.setState({ target: null });
    };
    switch (step.kind) {
      case "show": {
        settle();
        void revealCard(
          scrollTo,
          step.index,
          rows[step.index]?.id,
          target.askId,
          target.attention === true,
        );
        return;
      }
      case "elsewhere":
        settle();
        target.elsewhere?.();
        return;
      case "conversation":
        settle();
        // That conversation's list takes the same reveal once it is placed: its card, else its sheet.
        // A page that opens no conversation (a harness) opens the sheet.
        {
          const opened = holding.open();
          if (opened === null) target.elsewhere?.();
          else showAskInConversation({ ...target, conversation: opened });
        }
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
    anchorsOf,
    conversation,
    from,
    holding,
    left,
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
  attention: boolean,
): Promise<void> {
  if (rowId === undefined) return;
  const drawn = cardIn(rowId, askId);
  await scrollTo(index, drawn === null ? "jump" : wholeInView(drawn) ? "here" : "foot");
  const card = drawn?.isConnected === true ? drawn : await cardDrawn(rowId, askId);
  if (card !== null) ringAsk(card, drawn === null ? "end" : "nearest", attention);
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
 * An ask brought whole into view (`bringWhole`), rung once (`data-zerops-flash`, `attention` in the
 * attention ink), and focus in what it asks with: its field, else its first press.
 */
function ringAsk(ask: HTMLElement, block: "nearest" | "end", attention: boolean): void {
  bringWhole(ask, prefersReducedMotion() ? "auto" : "smooth", block);
  // The ring stands on what a person sees as the card: an ask's own card, or the card a sighted
  // wrapper holds (`SightedCard`), which would paint over a ring drawn on the wrapper.
  const held = ask.hasAttribute("data-ask-kind") ? null : ask.firstElementChild;
  const rung = held instanceof HTMLElement ? held : ask;
  rung.removeAttribute("data-zerops-flash");
  // Read, so a second press rings again.
  void rung.offsetWidth;
  rung.setAttribute("data-zerops-flash", attention ? "attention" : "");
  rung.addEventListener("animationend", () => rung.removeAttribute("data-zerops-flash"), {
    once: true,
  });
  const control =
    ask.querySelector<HTMLElement>("input:not(:disabled), textarea:not(:disabled)") ??
    ask.querySelector<HTMLElement>("button:not(:disabled):not([data-pending-user-input-toggle])");
  if (control === null) return;
  control.focus({ preventScroll: true });
  keepFocus(control);
}

/** The way back to the end's room over the composer, where it stands (`ScrollToEndButton`). */
const WAY_BACK_ROOM = 52;
/**
 * How far short of its card's place a jump lands, on the side it came from, for the card to glide
 * the rest: the jump and the glide read as one arrival.
 */
export const ARRIVAL_GLIDE = 96;
/** The room a row scrolled to keeps under the conversation's top (`MessagesTimeline`'s `viewOffset`). */
const TOP_ROOM = 24;

/**
 * How much of the window's bottom the conversation's composer covers: what stands there is not in
 * view. Nothing where the page has no composer (a harness's page).
 */
function coveredBelow(node: HTMLElement): number {
  const composer = node.ownerDocument.querySelector("[data-footer-composer]");
  const window = node.ownerDocument.defaultView;
  if (composer === null || window === null) return 0;
  return Math.max(0, Math.round(window.innerHeight - composer.getBoundingClientRect().top));
}

/** The room a card shown keeps over the pointer to what waits: a spacing step. */
const POINTER_ROOM = 8;

/**
 * Where the pointer over the conversation's foot begins, while it stands (`WaitingPointer`): a card
 * shown lands with its foot above it, never under it. `null` where none stands.
 */
function pointerTop(node: HTMLElement): number | null {
  const pointer = node.ownerDocument.querySelector(
    '[data-waiting-pointer] [data-slot="floating-action"][data-shown]',
  );
  return pointer === null ? null : pointer.getBoundingClientRect().top;
}

/**
 * How far over the composer a card's foot lands: clear of the way back to the end, and of the
 * pointer to what waits where it stands higher (`revealRow`'s first glide, so the card arrives
 * where `bringWhole` keeps it, in one move).
 */
export function footRoom(): number {
  const composer = document.querySelector("[data-footer-composer]");
  const pointer = composer === null ? null : pointerTop(composer as HTMLElement);
  if (composer === null || pointer === null) return WAY_BACK_ROOM;
  const above = composer.getBoundingClientRect().top - pointer + POINTER_ROOM;
  return Math.max(WAY_BACK_ROOM, Math.ceil(above));
}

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
 * composer, the way back to the end and the pointer to what waits; and how far the view runs on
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
  const over = (window?.innerHeight ?? box.bottom) - covered - (covered > 0 ? WAY_BACK_ROOM : 0);
  const pointer = pointerTop(ask);
  const floor = pointer === null ? over : Math.min(over, pointer - POINTER_ROOM);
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

/** A change's work card in the conversation, as a reveal finds it (`SightedCard`). */
export function changeCardId(change: {
  readonly groupId: string;
  readonly number: number;
}): string {
  return `change:${change.groupId}#${String(change.number)}`;
}
