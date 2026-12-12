import { useEffect, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";
import { scrollOwn } from "./timelineEndFollow";
import { HEIGHT_STEPS_ATTRIBUTE } from "./useRowHeightSteps";

/** The keys that scroll a list: pressed, a fold's carry gives way. */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
/** How long after a person's click what they shut is carried with its edge, while it eases shut. */
const CARRY_FOR_MS = 700;

/**
 * What a person opens or shuts in the conversation is theirs to read (K12): the press stays where
 * the pointer is, and only what is under it moves. Opening, the conversation stops following its
 * end (`onHoldReading`), so neither the end nor a glide moves what was pressed: what opens grows
 * down from it, in its own motion — save in the last row of a list following its end, where it
 * grows up into view. Shutting, the rows under it come up with its edge (see inside).
 */
export function useOpensInPlace(
  timelineViewportElement: HTMLDivElement | null,
  listRef: RefObject<LegendListRef | null>,
  outerFoldsRef: RefObject<Set<() => void>>,
  onHoldReading: () => void,
) {
  useEffect(() => {
    const wrapper = timelineViewportElement;
    if (!wrapper || typeof requestAnimationFrame !== "function") return;
    let until = 0;
    let holdsEnd: ResizeObserver | null = null;
    let heldRow: HTMLElement | null = null;
    const keepEnd = () => {
      const viewport = listRef.current?.getScrollableNode();
      if (!viewport || performance.now() > until) return;
      shrinkWith(viewport);
    };
    // What it shut moves the rest in the frame it shrinks, as the list will once it has heard
    // the row — the list hears it every other frame: the rows under it come up with its edge,
    // and at the conversation's end the view comes down with it. Left to the list, the rows under
    // it trailed its edge by a frame's shrink, and the view the browser clamped to the list's end
    // came down at half its pace.
    let carried: HTMLElement[] = [];
    let settling = 0;
    const uncarry = () => {
      for (const row of carried) row.style.translate = "";
      carried = [];
    };
    // How much of its shrink the list has not heard yet, and what to carry by it.
    const unheardOf = () => {
      const root = heldRow?.closest<HTMLElement>("[data-timeline-root]");
      const holder = root?.parentElement;
      const state = listRef.current?.getState();
      const key = root?.dataset.timelineRoot;
      const index = key === undefined ? undefined : state?.indexByKey(key);
      if (holder == null || state === undefined || index === undefined) return null;
      const unheard = Math.min(0, holder.getBoundingClientRect().height - state.sizeAtIndex(index));
      return { unheard, holder, index, state };
    };
    // Once the list has heard the last step, the rows it moved go without their carry.
    const settle = () => {
      settling = 0;
      if (carried.length === 0) return;
      const read = unheardOf();
      if (read === null || read.unheard > -0.5 || performance.now() > until + CARRY_FOR_MS)
        uncarry();
      else settling = requestAnimationFrame(settle);
    };
    const shrinkWith = (viewport: HTMLElement) => {
      // A fold places the rows itself, and so does a card that steps its own height.
      if (outerFoldsRef.current.size > 0) return;
      if (heldRow?.querySelector(`[${HEIGHT_STEPS_ATTRIBUTE}]`) != null) return;
      const read = unheardOf();
      uncarry();
      if (read === null) return;
      const { unheard, holder, index, state } = read;
      if (unheard < -0.5) {
        for (const row of holder.parentElement?.children ?? []) {
          const under = row.querySelector<HTMLElement>(":scope > [data-timeline-root]");
          const at = under?.dataset.timelineRoot;
          if (!(row instanceof HTMLElement) || at === undefined) continue;
          if ((state.indexByKey(at) ?? -1) <= index) continue;
          row.style.translate = `0 ${unheard}px`;
          carried.push(row);
        }
        if (settling === 0) settling = requestAnimationFrame(settle);
      }
      const end = viewport.scrollHeight - viewport.clientHeight + unheard;
      if (viewport.scrollTop - end > 0.5) scrollOwn(viewport, end);
    };
    const stop = () => {
      holdsEnd?.disconnect();
      holdsEnd = null;
      heldRow = null;
      uncarry();
      cancelAnimationFrame(settling);
      settling = 0;
    };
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
      stop();
      // Opening: the end no longer pulls the view, so the press stays under the pointer — but in
      // the conversation's last row, followed to its end, what opens grows up into view instead,
      // clear of the composer: held there, it grew under the composer, out of sight.
      if (button.getAttribute("aria-expanded") !== "true") {
        if (!(wrapper.hasAttribute("data-timeline-follows-end") && inLastRow(button)))
          onHoldReading();
        return;
      }
      heldRow = button.closest<HTMLElement>("[data-timeline-row-id]");
      if (heldRow === null || typeof ResizeObserver === "undefined") return;
      until = performance.now() + CARRY_FOR_MS;
      holdsEnd = new ResizeObserver(keepEnd);
      holdsEnd.observe(heldRow);
    };
    // Any scroll of the person's ends it: a wheel, a touch, the keys, the scrollbar.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) stop();
    };
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (event.target === listRef.current?.getScrollableNode()) stop();
    };
    wrapper.addEventListener("click", onClick, { capture: true });
    wrapper.addEventListener("wheel", stop, { passive: true });
    wrapper.addEventListener("touchmove", stop, { passive: true });
    wrapper.addEventListener("pointerdown", onPointerDown, { passive: true });
    wrapper.ownerDocument.addEventListener("keydown", onKey);
    return () => {
      stop();
      wrapper.removeEventListener("click", onClick, { capture: true });
      wrapper.removeEventListener("wheel", stop);
      wrapper.removeEventListener("touchmove", stop);
      wrapper.removeEventListener("pointerdown", onPointerDown);
      wrapper.ownerDocument.removeEventListener("keydown", onKey);
    };
  }, [listRef, onHoldReading, outerFoldsRef, timelineViewportElement]);
}
