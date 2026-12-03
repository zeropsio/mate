/**
 * An ask's two homes: its card in the conversation, and its row at the composer's top, which
 * stands whatever the scroll and is only lit while the card says it is in view (`composerTop`).
 * "Show in conversation" takes the person from the row to the card: the dock names the ask and which conversation row holds its
 * card, the conversation scrolls that row into view, rings the card and puts focus in it. A row in
 * turns the conversation has not read yet is read back to, a page at a time, the press finding it
 * meanwhile; a card in none of its turns is said to be gone.
 */
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { watchIntersections } from "~/lib/restingIntersections";
import { askedRequests, type MessagesTimelineRow } from "../chat/MessagesTimeline.logic";
import { revealStep } from "./askReveal.logic";

interface AskRevealTarget {
  readonly askId: string;
  readonly threadKey?: string;
  /** Whether a conversation row holds the ask's card; the last row that does is the one shown. */
  readonly holds: (row: MessagesTimelineRow) => boolean;
}

/**
 * A press to show an ask that has not reached its card yet: `finding` while the conversation's
 * earlier turns are read back to it, `gone` where none of its turns holds it, `unread` where
 * earlier turns asked for did not come.
 */
export type AskRevealStanding = "finding" | "gone" | "unread";

const useReveal = create<{
  readonly target: AskRevealTarget | null;
  readonly standing: Readonly<Record<string, AskRevealStanding>>;
}>()(() => ({ target: null, standing: {} }));

const standWith = (askId: string, standing: AskRevealStanding | null) =>
  useReveal.setState((state) => {
    if ((state.standing[askId] ?? null) === standing) return state;
    const { [askId]: _was, ...rest } = state.standing;
    return { standing: standing === null ? rest : { ...rest, [askId]: standing } };
  });

/** Asks the conversation to show an ask's card; a second press asks again. */
export function showAskInConversation(target: AskRevealTarget): void {
  useReveal.setState(({ standing }) => {
    const { [target.askId]: _was, ...rest } = standing;
    return { target: { ...target }, standing: rest };
  });
}

/** How a press to show this ask stands while it has not reached the card; `null` otherwise. */
export function useAskRevealStanding(askId: string): AskRevealStanding | null {
  return useReveal((state) => state.standing[askId] ?? null);
}

/** The conversation's waiting ask, whichever it is: what its status's press finds by the row. */
const WAITING_ASK = "waiting";

/** How the status's press to the waiting ask stands (`useAskRevealStanding`). */
export function useWaitingAskRevealStanding(): AskRevealStanding | null {
  return useAskRevealStanding(WAITING_ASK);
}

/**
 * Takes the person to the ask the open conversation waits on: where it is drawn, else by the row of
 * its card — any of `requestIds`, the engine requests still open (`openCardedAsksKey`), however far
 * back — and rung once there. With none named, the conversation's last row, where a waiting ask
 * stands once nothing runs.
 */
export function showWaitingAskAnywhere(requestIds: ReadonlyArray<string>): void {
  if (showWaitingAsk()) return;
  const open = new Set(requestIds);
  showAskInConversation({
    askId: WAITING_ASK,
    holds: open.size === 0 ? () => true : (row) => askedRequests(row).some((id) => open.has(id)),
  });
}

/** A door from outside the conversation reveals its ask after that conversation opens. */
export function showWaitingAskInThread(thread: ScopedThreadRef, turnId: string | undefined): void {
  showAskInConversation({
    askId: WAITING_ASK,
    threadKey: scopedThreadKey(thread),
    holds:
      turnId === undefined ? () => true : (row) => row.kind === "record" && row.turnId === turnId,
  });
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
 * The conversation's side: the row that holds the asked card, scrolled to by `scrollTo` (the
 * list's own way there, so it stops following its end), then the card rung and focus in its first
 * control. A row the list does not hold yet is read back to through its earlier turns (`revealStep`).
 * Only the list shown takes a reveal; one it holds when it stops showing ends there.
 */
export function useAskReveal(
  rows: ReadonlyArray<MessagesTimelineRow>,
  scrollTo: (index: number) => Promise<void> | undefined,
  earlier: EarlierTurns | null,
  shown: boolean,
  threadKey: string,
): void {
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
    if (
      target === null ||
      !shown ||
      (target.threadKey !== undefined && target.threadKey !== threadKey)
    )
      return;
    const before = held.current;
    // A press for another ask takes over: the one before says nothing any more.
    if (before !== null && before.target !== target) standWith(before.target.askId, null);
    const mine: HeldReveal = before?.target === target ? before : { target, asked: null };
    held.current = mine;
    if (mine.asked !== null && loading) mine.asked.seenLoading = true;
    const next = revealStep({
      index: rows.findLastIndex(target.holds),
      earlier: from === null ? null : { from, loading },
      asked: mine.asked,
    });
    // A page asked for that has not come by its deadline did not come.
    const overdue = mine.asked !== null && woke >= mine.asked.at + EARLIER_PAGE_DEADLINE_MS;
    const step = next.kind === "wait" && overdue ? ({ kind: "unread" } as const) : next;
    const settle = (standing: AskRevealStanding | null) => {
      held.current = null;
      if (useReveal.getState().target === target) useReveal.setState({ target: null });
      standWith(target.askId, standing);
    };
    switch (step.kind) {
      case "show": {
        settle(null);
        const rowId = rows[step.index]?.id;
        void Promise.resolve(scrollTo(step.index)).then(() => {
          const row =
            rowId === undefined
              ? null
              : document.querySelector<HTMLElement>(
                  `[data-timeline-row-id="${CSS.escape(rowId)}"]`,
                );
          // Its card in the row; the waiting ask's, the one there still waiting.
          const card =
            row?.querySelector<HTMLElement>(
              `[data-ask-density="full"][data-ask-id="${CSS.escape(target.askId)}"]`,
            ) ??
            row?.querySelector<HTMLElement>(
              target.askId === WAITING_ASK
                ? '[data-ask-density="full"][data-ask-state="waiting"]'
                : '[data-ask-density="full"]',
            );
          if (card != null) ringAsk(card);
          else if (target.askId === WAITING_ASK) showWaitingAsk();
        });
        return;
      }
      case "gone":
      case "unread":
        settle(step.kind);
        return;
      case "read-earlier":
        mine.asked = { from: from ?? "", at: performance.now(), seenLoading: false };
        standWith(target.askId, "finding");
        setDeadline(EARLIER_PAGE_DEADLINE_MS);
        onLoadEarlier?.();
        return;
      case "wait":
        standWith(target.askId, "finding");
        return;
    }
  }, [from, loading, onLoadEarlier, rows, scrollTo, setDeadline, shown, target, threadKey, woke]);
  // A list that stops showing ends the reveal it holds, and says nothing of it any more.
  useEffect(() => {
    if (!shown) return;
    return () => {
      const mine = held.current;
      held.current = null;
      if (mine === null) return;
      if (useReveal.getState().target === mine.target) useReveal.setState({ target: null });
      standWith(mine.target.askId, null);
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

/**
 * Takes the person to what the open conversation waits on them for, where it is drawn now: the ask
 * above the composer, else the last card still waiting in the conversation (`ringAsk`). `false`
 * where neither is drawn — a card the list has set aside — and the caller goes by the card's row
 * (`showAskInConversation`).
 */
export function showWaitingAsk(root: ParentNode = document): boolean {
  const ask =
    root.querySelector<HTMLElement>("[data-chat-composer-asks]") ??
    [
      ...root.querySelectorAll<HTMLElement>('[data-ask-density="full"][data-ask-state="waiting"]'),
    ].at(-1);
  if (ask === undefined) return false;
  ringAsk(ask);
  return true;
}

/**
 * An ask brought into view, rung once (`data-zerops-flash`), and focus in what it asks with.
 */
function ringAsk(ask: HTMLElement): void {
  const still = prefersReducedMotion();
  ask.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  ask.removeAttribute("data-zerops-flash");
  // Read, so a second press rings again.
  void ask.offsetWidth;
  ask.setAttribute("data-zerops-flash", "");
  ask.addEventListener("animationend", () => ask.removeAttribute("data-zerops-flash"), {
    once: true,
  });
  const control = ask.querySelector<HTMLElement>(
    "input:not(:disabled), textarea:not(:disabled), button:not(:disabled):not([data-pending-user-input-toggle])",
  );
  if (control === null) return;
  control.focus({ preventScroll: true });
  keepFocus(control);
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

/** The asks whose card is drawn in the conversation, and whether each is in view. */
const useOnScreen = create<{ readonly cards: Readonly<Record<string, boolean>> }>()(() => ({
  cards: {},
}));

const setOnScreen = (askId: string, onScreen: boolean | null) =>
  useOnScreen.setState(({ cards }) => {
    if (onScreen === null) {
      const { [askId]: _gone, ...rest } = cards;
      return { cards: rest };
    }
    return cards[askId] === onScreen ? { cards } : { cards: { ...cards, [askId]: onScreen } };
  });

/**
 * Whether an ask's card is in view in the conversation. A card scrolled away, or not drawn (its
 * row unloaded or set aside by the list), is not.
 */
export function useAskCardOnScreen(askId: string | null): boolean {
  return useOnScreen((state) => askId !== null && state.cards[askId] === true);
}

/** Which of these cards are in view in the conversation, as one key per line. */
export function useAskCardsInView(askIds: ReadonlyArray<string>): ReadonlySet<string> {
  // A string selects stably: the set is made again only when what is in view changed.
  const key = useOnScreen((state) =>
    askIds.filter((askId) => state.cards[askId] === true).join("\n"),
  );
  return useMemo(() => new Set(key === "" ? [] : key.split("\n")), [key]);
}

/**
 * A change's box in the conversation, as what reads whether it is in view names it: the strip
 * above the composer lights the change's line while it is, as the stack lights an ask's row.
 */
export function changeCardId(change: {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
}): string {
  return `change:${change.groupId}/${change.repository}#${String(change.number)}`;
}

/**
 * The card's side: a ref that says whether at least half of the card is in view. A card just
 * drawn counts as out of view until it is measured, so a row is never lit for a card drawn out of
 * sight.
 */
export function useReportAskOnScreen(askId: string) {
  const sighted = use(AskCardSighted);
  return useCallback(
    (node: HTMLElement | null) => {
      if (node === null || !sighted) return;
      const observer = watchIntersections(
        (entries) => {
          const entry = entries.at(-1);
          if (entry !== undefined) setOnScreen(askId, entry.intersectionRatio >= 0.5);
        },
        { threshold: [0, 0.5, 1] },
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
 * Whether the cards drawn here are the conversation's own, whose being in view lights their row
 * above the composer: a copy drawn elsewhere (the Board proposals' dialog) says nothing of it.
 */
export const AskCardSighted = createContext(true);

/**
 * What a conversation's watch or card holds open above the composer, in its place of the stack
 * (`composerTop`): its row, drawn by `render`.
 */
export interface DockedAsk {
  readonly askId: string;
  readonly place: "ask" | "crew" | "proposals";
  /** The cards in the conversation it stands for, lit while one is in view; its own by default. */
  readonly cards?: ReadonlyArray<string> | undefined;
  readonly render: () => ReactNode;
}

/**
 * What each conversation's watches and cards hold open above the composer, in the order offered.
 * A card offers its ask while it waits on the person and takes it back once settled; a card
 * scrolled out of the list keeps its offer. The row's own form settles it too.
 */
const useDocked = create<{
  readonly byThread: Readonly<Record<string, ReadonlyArray<DockedAsk>>>;
}>()(() => ({ byThread: {} }));

/** Offers a row, or draws it anew in the place it already holds. */
export function dockAsk(threadKey: string, ask: DockedAsk): void {
  useDocked.setState(({ byThread }) => {
    const held = byThread[threadKey] ?? [];
    const at = held.findIndex((each) => each.askId === ask.askId);
    return {
      byThread: {
        ...byThread,
        [threadKey]:
          at < 0 ? [...held, ask] : held.map((each, index) => (index === at ? ask : each)),
      },
    };
  });
}

export function undockAsk(threadKey: string, askId: string): void {
  useDocked.setState(({ byThread }) => {
    const held = byThread[threadKey];
    if (held === undefined || !held.some((each) => each.askId === askId)) return { byThread };
    return { byThread: { ...byThread, [threadKey]: held.filter((each) => each.askId !== askId) } };
  });
}

const NONE_DOCKED: ReadonlyArray<DockedAsk> = [];

/** Everything a conversation's watches and cards hold open above the composer. */
export function useDockedAsks(threadKey: string | null): ReadonlyArray<DockedAsk> {
  return useDocked((state) =>
    threadKey === null ? NONE_DOCKED : (state.byThread[threadKey] ?? NONE_DOCKED),
  );
}
