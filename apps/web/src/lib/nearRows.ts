import { flushSync } from "react-dom";

import { watchIntersections, type RestingIntersections } from "./restingIntersections";

/** How far past its list's edge a row is built: some five rows, so a scroll finds them drawn. */
const BEYOND_PX = 400;
/** A list not laid out (a closed sheet) says no places: its first screen of rows is built. */
const UNLAID_ROWS = 16;

interface List {
  readonly rows: Map<Element, () => void>;
  readonly watching: RestingIntersections | undefined;
  /** Looks at every row as the list scrolls, before that frame is painted. */
  readonly look: () => void;
}

const lists = new Map<Element | null, List>();
const unlaid = new WeakMap<Element, number>();

function isNear(row: Element, scroller: Element | null): boolean {
  const { top, bottom, height } = row.getBoundingClientRect();
  if (height === 0) {
    const before = scroller === null ? 0 : (unlaid.get(scroller) ?? 0);
    if (scroller !== null) unlaid.set(scroller, before + 1);
    return before < UNLAID_ROWS;
  }
  const view = scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  return bottom > view.top - BEYOND_PX && top < view.bottom + BEYOND_PX;
}

/**
 * Calls `near` once `row` stands in or near its list's view: at once where it already does, so a
 * layout effect draws it before the paint, else when a scroll or a changed size brings it there.
 */
export function watchNear(row: Element, near: () => void): () => void {
  const scroller = row.closest('[data-slot="scroll-area-viewport"]');
  if (isNear(row, scroller)) {
    near();
    return () => {};
  }
  let list = lists.get(scroller);
  if (list === undefined) {
    const rows = new Map<Element, () => void>();
    const look = () => {
      const nears = [...rows].filter(([row]) => isNear(row, scroller));
      if (nears.length > 0) flushSync(() => nears.forEach(([, near]) => near()));
    };
    list = {
      rows,
      look,
      watching: watchIntersections(
        (entries) => {
          for (const entry of entries) if (entry.isIntersecting) rows.get(entry.target)?.();
        },
        { root: scroller, rootMargin: `${String(BEYOND_PX)}px 0px` },
      ),
    };
    lists.set(scroller, list);
    scroller?.addEventListener("scroll", look, { passive: true });
  }
  const { rows, watching, look } = list;
  rows.set(row, near);
  watching?.observe(row);
  return () => {
    rows.delete(row);
    watching?.unobserve(row);
    if (rows.size > 0) return;
    watching?.disconnect();
    scroller?.removeEventListener("scroll", look);
    lists.delete(scroller);
  };
}
