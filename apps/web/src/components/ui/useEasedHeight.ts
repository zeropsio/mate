import { useCallback, useLayoutEffect, useRef, type RefCallback } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

/**
 * A box that eases to its content's height as what it holds changes (`act`), from the height it
 * stood at. Within one act it follows its content: a fold opening moves it by itself. `inner` is the
 * box's other ref, reached through this one; without an act nothing else happens.
 */
export function useEasedHeight<T extends HTMLElement>(
  inner: RefCallback<T>,
  act: string | undefined,
): RefCallback<T> {
  const box = useRef<T | null>(null);
  const stood = useRef(0);
  useLayoutEffect(() => {
    const node = box.current;
    if (node === null || act === undefined || prefersReducedMotion()) return;
    const from = stood.current;
    const to = node.offsetHeight;
    if (from === 0 || Math.abs(from - to) <= 1) return;
    node.animate([{ height: `${String(from)}px` }, { height: `${String(to)}px` }], {
      duration: 240,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
  }, [act]);
  const eases = act !== undefined;
  return useCallback(
    (node: T | null) => {
      const left = inner(node);
      box.current = node;
      if (node === null || !eases) return left;
      // A dialog mounts what it holds after itself: its height is known from here, not an effect.
      const observer = new ResizeObserver(() => {
        stood.current = node.offsetHeight;
      });
      observer.observe(node);
      return () => {
        observer.disconnect();
        box.current = null;
        stood.current = 0;
        if (typeof left === "function") left();
      };
    },
    [eases, inner],
  );
}
