/**
 * Rows that change their order glide to their new places: a subagent that ends leaves the list at
 * work for the finished one, and what stood around it closes up, in one move instead of one frame.
 *
 * Each row is found by `data-glide-row`, its value the row's own. `order` says how they stand; only
 * a change of it moves them; a row that was not there is simply there, or fades in where the list
 * asks for it (`fresh`). Where each stood is read whenever the list's own height settles, so a
 * fold opened in between is never mistaken for a move.
 */
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

const GLIDE_MS = 260;
const EASE_OUT_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";

export function useRowsGlide(
  list: RefObject<HTMLElement | null>,
  order: string,
  { fresh }: { readonly fresh?: "fades" } = {},
): void {
  const stood = useRef<ReadonlyMap<string, number>>(new Map());
  const stoodIn = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (list.current === null || stoodIn.current === order) return;
    stoodIn.current = order;
    const before = stood.current;
    const now = topsIn(list.current);
    stood.current = new Map([...now].map(([row, top]) => [row.dataset.glideRow ?? "", top]));
    if (prefersReducedMotion()) return;
    for (const [row, top] of now) {
      const was = before.get(row.dataset.glideRow ?? "");
      const moves =
        was === undefined
          ? fresh === "fades" && before.size > 0
            ? [{ opacity: 0 }, { opacity: 1 }]
            : null
          : Math.abs(was - top) < 1
            ? null
            : [{ translate: `0 ${was - top}px` }, { translate: "0 0" }];
      if (moves !== null) row.animate(moves, { duration: GLIDE_MS, easing: EASE_OUT_STRONG });
    }
  }, [list, order, fresh]);

  useEffect(() => {
    const element = list.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      stood.current = new Map(
        [...topsIn(element)].map(([row, top]) => [row.dataset.glideRow ?? "", top]),
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [list]);
}

/**
 * Each row's top in the list as laid out, a glide's translate left out; a row in a closed fold stands
 * nowhere. The list is positioned.
 */
function topsIn(list: HTMLElement): ReadonlyMap<HTMLElement, number> {
  const tops = new Map<HTMLElement, number>();
  for (const row of list.querySelectorAll<HTMLElement>("[data-glide-row]")) {
    if (row.closest("[inert]") !== null) continue;
    let top = 0;
    let at: HTMLElement | null = row;
    while (at !== null && at !== list) {
      top += at.offsetTop;
      at = at.offsetParent instanceof HTMLElement ? at.offsetParent : null;
    }
    tops.set(row, top);
  }
  return tops;
}
