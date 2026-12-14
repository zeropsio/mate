import { useEffect, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";

/**
 * What a person opens or shuts in the conversation is theirs to read (K12): the press stays where
 * the pointer is, and only what is under it moves. Opening, the conversation stops following its
 * end (`onHoldReading`), so neither the end nor a glide moves what was pressed: what opens grows
 * down from it, in its own motion — save in the last row of a list following its end, where it
 * grows up into view. Shutting, the list places the rows under it in the frame it shrinks.
 */
export function useOpensInPlace(
  timelineViewportElement: HTMLDivElement | null,
  listRef: RefObject<LegendListRef | null>,
  onHoldReading: () => void,
) {
  useEffect(() => {
    const wrapper = timelineViewportElement;
    if (!wrapper) return;
    // Whether a press stands in the list's last row.
    const inLastRow = (press: Element) => {
      const key = press.closest<HTMLElement>("[data-timeline-root]")?.dataset.timelineRoot;
      const state = listRef.current?.getState();
      if (key === undefined || state === undefined) return false;
      return state.indexByKey(key) === state.data.length - 1;
    };
    const onClick = (event: globalThis.MouseEvent) => {
      const button =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[aria-expanded]")
          : null;
      // A menu's trigger opens a popup over the list, nothing in it.
      if (button === null || button.hasAttribute("aria-haspopup")) return;
      // Opening: the end no longer pulls the view, so the press stays under the pointer — but in
      // the conversation's last row, followed to its end, what opens grows up into view instead,
      // clear of the composer: held there, it grew under the composer, out of sight. Shutting, the
      // list places the rows under it as it shrinks.
      if (button.getAttribute("aria-expanded") === "true") return;
      if (!(wrapper.hasAttribute("data-timeline-follows-end") && inLastRow(button)))
        onHoldReading();
    };
    wrapper.addEventListener("click", onClick, { capture: true });
    return () => wrapper.removeEventListener("click", onClick, { capture: true });
  }, [listRef, onHoldReading, timelineViewportElement]);
}
