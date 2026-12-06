import { MOTION } from "@t3tools/shared/brand";
import { useLayoutEffect, useRef, type RefObject } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

/** How long a row whose state changed while the person watched stays lit: longer than the scale, so the eye finds it. */
const FLASH_MS = 600;

/** Where a row or a lane's heading stood after the last paint, in its list's own box. */
interface Stood {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  /** Its columns, for a copy of a row that left to stand in its list's columns. */
  readonly columns: string;
  readonly state: string;
  readonly node: HTMLElement;
  /** It stood in a lane's rest, which folds it away itself (`BoardLanes`): it leaves without a fade. */
  readonly folded: boolean;
}

/** What folds a lane's rest open and shut: the kit's collapsible panel. */
const FOLD = '[data-slot="collapsible-panel"]';

/**
 * The Board's rows move instead of jumping, while the person watches: after every paint each row
 * (`data-zerops-row`, the one key it alone has, its state in `data-state`) and each lane's heading (`data-zerops-lane`) is
 * measured in the list's box; one that stood elsewhere slides from there (transform only), a row
 * that arrives fades in rising 4 px, one that leaves fades where it stood, and a row whose state
 * changed is lit once. Nothing moves on the first paint of a read Board (`ready`), nor under
 * reduced motion.
 */
export function useRowMotion(list: RefObject<HTMLElement | null>, ready: boolean): void {
  const stood = useRef<ReadonlyMap<string, Stood>>(new Map());
  const primed = useRef(false);
  useLayoutEffect(() => {
    const host = list.current;
    if (host === null || !ready) {
      stood.current = new Map();
      primed.current = false;
      return;
    }
    const moves = primed.current && !prefersReducedMotion();
    const box = host.getBoundingClientRect();
    const now = new Map<string, Stood>();
    for (const node of host.querySelectorAll<HTMLElement>(
      "[data-zerops-row], [data-zerops-lane]",
    )) {
      // A row by its own key, never by its task's: a task with two changes draws two rows, and a
      // change no task carries has no task to be found by.
      const key =
        node.dataset.zeropsRow === undefined
          ? `lane:${node.dataset.zeropsLane ?? ""}`
          : `row:${node.dataset.zeropsRow}`;
      const rect = node.getBoundingClientRect();
      const here: Stood = {
        top: rect.top - box.top,
        left: rect.left - box.left,
        width: rect.width,
        columns:
          node.dataset.zeropsRow === undefined ? "" : getComputedStyle(node).gridTemplateColumns,
        state: node.dataset.state ?? "",
        node,
        folded: node.closest(FOLD) !== null,
      };
      now.set(key, here);
      if (!moves) continue;
      const before = stood.current.get(key);
      if (before === undefined) {
        node.animate(
          [
            { opacity: 0, transform: "translateY(4px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: MOTION.duration.base, easing: MOTION.easing.out },
        );
        continue;
      }
      if (Math.abs(before.top - here.top) >= 1)
        node.animate(
          [{ transform: `translateY(${String(before.top - here.top)}px)` }, { transform: "none" }],
          { duration: MOTION.duration.base, easing: MOTION.easing.out },
        );
      if (before.state !== here.state) flash(node);
    }
    if (moves)
      for (const [key, before] of stood.current)
        if (!now.has(key) && !before.folded) fadeWhereItStood(host, before);
    stood.current = now;
    primed.current = true;
  });
  // A lane's rest folding open or shut moves what stands under it with no render of the list's:
  // once it stands still, where everything stands is measured again, so the next change slides
  // from there and not from where it stood before the fold.
  useLayoutEffect(() => {
    const host = list.current;
    if (host === null || !ready) return;
    const settled = (event: TransitionEvent) => {
      if (!(event.target instanceof Element) || !event.target.matches(FOLD)) return;
      const box = host.getBoundingClientRect();
      stood.current = new Map(
        [...stood.current].flatMap(([key, before]) => {
          if (!before.node.isConnected) return [];
          const rect = before.node.getBoundingClientRect();
          return [[key, { ...before, top: rect.top - box.top, left: rect.left - box.left }]];
        }),
      );
    };
    host.addEventListener("transitionend", settled);
    host.addEventListener("transitioncancel", settled);
    return () => {
      host.removeEventListener("transitionend", settled);
      host.removeEventListener("transitioncancel", settled);
    };
  }, [list, ready]);
}

/** Lights a row's press once, in the picked ground, fading out. */
function flash(row: HTMLElement): void {
  const press = row.querySelector<HTMLElement>("[data-press]");
  if (press === null) return;
  const lit = getComputedStyle(press).getPropertyValue("--color-item-picked").trim();
  if (lit === "") return;
  press.animate([{ backgroundColor: lit }, { backgroundColor: "transparent" }], {
    duration: FLASH_MS,
    easing: MOTION.easing.out,
  });
}

/**
 * A row or heading the list no longer draws: a still copy of it stands where it stood and fades
 * out, so its place empties instead of vanishing.
 */
function fadeWhereItStood(host: HTMLElement, before: Stood): void {
  const ghost = before.node.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) return;
  ghost.removeAttribute("data-zerops-row");
  ghost.removeAttribute("data-zerops-task");
  ghost.removeAttribute("data-zerops-lane");
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: "absolute",
    top: `${String(before.top)}px`,
    left: `${String(before.left)}px`,
    width: `${String(before.width)}px`,
    ...(before.columns === "" ? {} : { gridTemplateColumns: before.columns }),
    margin: "0",
    pointerEvents: "none",
  });
  host.append(ghost);
  ghost
    .animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: MOTION.duration.quick,
      easing: MOTION.easing.out,
    })
    .addEventListener("finish", () => {
      ghost.remove();
    });
}
