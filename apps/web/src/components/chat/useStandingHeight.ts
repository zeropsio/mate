/**
 * A live card never draws in for a shorter step: "Thinking" after a command of two lines took the
 * card's foot up and the next command put it back, and the conversation over a view at its end
 * went down and up with it, 14 to 56 px a step. The room a step leaves stays under the working
 * row, whose words stand where they stood, and the next lines take it.
 *
 * Only as much as a few lines: past `STANDS_OVER_PX` the card would stand hollow, and it eases to
 * what it holds as it always did. Let go as its run ends, before its fold is measured, and as the
 * window resizes, which wraps its lines anew.
 */
import { useLayoutEffect, type RefObject } from "react";

import type { Rooms } from "./runRoom";

/** The most room a card keeps under what it holds: three of its lines. */
const STANDS_OVER_PX = 72;

export function useStandingHeight({
  rootRef,
  roomsRef,
  keeps,
}: {
  readonly rootRef: RefObject<HTMLElement | null>;
  readonly roomsRef: { readonly current: Rooms | null };
  /** Its run goes on, its work in sight and watched. */
  readonly keeps: boolean;
}): void {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!keeps || root === null || typeof ResizeObserver === "undefined") return;
    let held = 0;
    const letGo = () => {
      held = 0;
      root.style.minHeight = "";
    };
    // Read once the page is laid out, before it paints: a read costs no layout of its own.
    const read = () => {
      const box = root.getBoundingClientRect();
      if (box.height === 0) return;
      const foot = Math.max(
        box.top,
        ...[...root.children].map((child) => child.getBoundingClientRect().bottom),
      );
      const over = held - (foot - box.top);
      if (over > STANDS_OVER_PX) {
        const from = box.height;
        letGo();
        roomsRef.current?.easeFrom(root, from);
        return;
      }
      if (box.height <= held) return;
      held = box.height;
      root.style.minHeight = `${held}px`;
    };
    const sizes = new ResizeObserver(read);
    sizes.observe(root);
    for (const child of root.children) sizes.observe(child);
    const joins = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) if (node instanceof Element) sizes.observe(node);
    });
    joins.observe(root, { childList: true });
    window.addEventListener("resize", letGo);
    return () => {
      sizes.disconnect();
      joins.disconnect();
      window.removeEventListener("resize", letGo);
      letGo();
    };
  }, [rootRef, roomsRef, keeps]);
}
