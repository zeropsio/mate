import { useEffect, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";

/**
 * An open in the conversation's last row while the list follows its end: the row it opens, and the
 * scroll the end may take the view to (`until`: where it stood as it was pressed, and the open's
 * way, decided once then). Past it the conversation stops following its end, and the rest of what
 * opens grows down from there, under the composer, a scroll away.
 */
export interface OpenedAtEnd {
  readonly row: string;
  readonly until: number;
}

/**
 * How far an open at the end may take the view up: until the pressed line stands at the top of
 * what is read, under the conversation's top fade and a line's breath below it. Grown up any
 * further it left the view: on a phone, Done of 484 px threw the line just pressed off its top.
 */
export function openingWay(at: {
  readonly pressedTop: number;
  /** The pressed line's own height: the breath left over it. */
  readonly pressedHeight: number;
  readonly viewTop: number;
  /** The conversation's top fade (`--topbar-scroll-fade-height`). */
  readonly fade: number;
}): number {
  return Math.max(0, at.pressedTop - (at.viewTop + at.fade + at.pressedHeight));
}

/**
 * What of a step's growth the end carries within the open's way, from where the view stands now
 * (`top`), and what grows on down.
 */
export function takenOfOpening(
  opened: Pick<OpenedAtEnd, "until">,
  grew: number,
  top: number,
): { readonly carried: number; readonly down: number } {
  const carried = Math.min(Math.max(0, grew), Math.max(0, opened.until - top));
  return { carried, down: Math.max(0, grew) - carried };
}

/** A length a stylesheet gave in px or rem, in px; 0 for none. */
function pixels(length: string): number {
  const value = Number.parseFloat(length);
  if (!Number.isFinite(value)) return 0;
  if (!length.trim().endsWith("rem")) return value;
  return value * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
}

/**
 * What a person opens or shuts in the conversation is theirs to read (K12): the press stays where
 * the pointer is, and only what is under it moves. Opening, the conversation stops following its
 * end (`onHoldReading`), so neither the end nor a glide moves what was pressed: what opens grows
 * down from it, in its own motion — save in the last row of a list following its end, where it
 * grows up into view (941ea601b9: held there, it grew under the composer, out of sight), but no
 * further than the pressed line standing at the top of what is read (`openedRef`, `openingWay`).
 * Shutting, the list places the rows under it in the frame it shrinks.
 */
export function useOpensInPlace(
  timelineViewportElement: HTMLDivElement | null,
  listRef: RefObject<LegendListRef | null>,
  onHoldReading: () => void,
  openedRef: { current: OpenedAtEnd | null },
) {
  useEffect(() => {
    const wrapper = timelineViewportElement;
    if (!wrapper) return;
    // The list's last row a press stands in, by its key; `null` for any other.
    const lastRowOf = (press: Element) => {
      const key = press.closest<HTMLElement>("[data-timeline-root]")?.dataset.timelineRoot;
      const state = listRef.current?.getState();
      if (key === undefined || state === undefined) return null;
      return state.indexByKey(key) === state.data.length - 1 ? key : null;
    };
    // Whether a press opens the work of the conversation's latest run: its card's own head, its
    // reply under it, so its row is not the list's last. What opens there grew down under the
    // message field, a line or two of it in sight; it grows up into view where its whole room
    // (`--run-card-cap` at most) leaves the pressed line in what is read.
    const opensLatestWork = (press: HTMLElement) => {
      if (!press.hasAttribute("data-run-now-fold")) return false;
      const key = press.closest<HTMLElement>("[data-timeline-root]")?.dataset.timelineRoot;
      const state = listRef.current?.getState();
      const view = listRef.current?.getScrollableNode();
      if (key === undefined || state === undefined || !(view instanceof HTMLElement)) return false;
      const at = state.indexByKey(key);
      if (at === undefined) return false;
      const after = state.data.slice(at + 1) as ReadonlyArray<{
        readonly kind: string;
        readonly message?: { readonly role: string };
      }>;
      if (after.some((row) => row.kind === "record" || row.message?.role === "user")) return false;
      const pressed = press.getBoundingClientRect();
      const way = openingWay({
        pressedTop: pressed.top,
        pressedHeight: pressed.height,
        viewTop: view.getBoundingClientRect().top,
        fade: pixels(getComputedStyle(view).getPropertyValue("--topbar-scroll-fade-height")),
      });
      return way >= pixels(getComputedStyle(press).getPropertyValue("--run-card-cap"));
    };
    const onClick = (event: globalThis.MouseEvent) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[aria-expanded]")
          : null;
      // A menu's trigger opens a popup over the list, nothing in it.
      if (button === null || button.hasAttribute("aria-haspopup")) return;
      openedRef.current = null;
      if (button.getAttribute("aria-expanded") === "true") return;
      const follows = wrapper.hasAttribute("data-timeline-follows-end");
      if (follows && opensLatestWork(button)) return;
      const row = follows ? lastRowOf(button) : null;
      const view = listRef.current?.getScrollableNode();
      if (row === null || !(view instanceof HTMLElement)) {
        onHoldReading();
        return;
      }
      const pressed = button.getBoundingClientRect();
      openedRef.current = {
        row,
        until:
          view.scrollTop +
          openingWay({
            pressedTop: pressed.top,
            pressedHeight: pressed.height,
            viewTop: view.getBoundingClientRect().top,
            fade: pixels(getComputedStyle(view).getPropertyValue("--topbar-scroll-fade-height")),
          }),
      };
    };
    wrapper.addEventListener("click", onClick, { capture: true });
    return () => wrapper.removeEventListener("click", onClick, { capture: true });
  }, [listRef, onHoldReading, openedRef, timelineViewportElement]);
}
