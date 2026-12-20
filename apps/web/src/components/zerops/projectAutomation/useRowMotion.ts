import { MOTION } from "@t3tools/shared/brand";
import { useLayoutEffect, useRef, type RefObject } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

/** How long a row whose state changed while the person watched stays lit: longer than the scale, so the eye finds it. */
const FLASH_MS = 600;

/** How far a row that arrives rises into its place. */
const RISE_PX = 4;

/** Where a row or a lane's heading stood after the last paint, in its list's own box. */
interface Stood {
  /** Its place in the layout, without what a glide still carries it by. */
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

/** A row or heading on its way: its animation and how far above its place it set out (px). */
interface Glide {
  readonly animation: Animation;
  readonly from: number;
  readonly node: HTMLElement;
}

/** What folds a lane's rest open and shut: the kit's collapsible panel. */
const FOLD = '[data-slot="collapsible-panel"]';

/**
 * The Board's rows move instead of jumping, while the person watches: after every paint each row
 * (`data-zerops-row`, the one key it alone has, its state in `data-state`) and each lane's heading
 * (`data-zerops-lane`) is measured in the list's box; one that stood elsewhere glides from where
 * it is seen now (transform only), so a change that lands mid-glide carries on from there; a row
 * or heading that arrives fades in rising 4 px, one that leaves fades where it was seen, and a
 * row whose state changed is lit once. A lane that gains its first row or loses its last moves as
 * its row does. A change that would carry anything further than the window is tall is one short
 * fade of the lanes instead of a storm of travel. A row that held the keyboard's focus keeps it
 * where it lands. Nothing moves on the lanes' first paint (`ready`), nor under reduced
 * motion.
 */
export function useRowMotion(list: RefObject<HTMLElement | null>, ready: boolean): void {
  const stood = useRef<ReadonlyMap<string, Stood>>(new Map());
  const glides = useRef(new Map<string, Glide>());
  const primed = useRef(false);
  // What held the focus inside the list last: a row that moved is focused again where it lands.
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const host = list.current;
    if (host === null || !ready) {
      stood.current = new Map();
      glides.current.clear();
      primed.current = false;
      return;
    }
    const moves = primed.current && !prefersReducedMotion();
    const box = host.getBoundingClientRect();
    const now = new Map<string, Stood>();
    const arrived: Array<HTMLElement> = [];
    const travel: Array<{ readonly key: string; readonly node: HTMLElement; readonly by: number }> =
      [];
    const lit: Array<HTMLElement> = [];
    const lost = document.activeElement === null || document.activeElement === document.body;
    for (const node of host.querySelectorAll<HTMLElement>(
      "[data-zerops-row], [data-zerops-lane]",
    )) {
      const key = keyOf(node);
      const rect = node.getBoundingClientRect();
      const before = stood.current.get(key);
      const glide = glides.current.get(key);
      const here: Stood = {
        top: rect.top - box.top - (glide?.node === node ? carried(glide) : 0),
        left: rect.left - box.left,
        width: rect.width,
        columns:
          node.dataset.zeropsRow === undefined ? "" : getComputedStyle(node).gridTemplateColumns,
        state: node.dataset.state ?? "",
        node,
        folded: node.closest(FOLD) !== null,
      };
      now.set(key, here);
      if (before !== undefined && before.node !== node && lost) refocus(before.node, node, focused);
      if (!moves) continue;
      if (before === undefined) {
        arrived.push(node);
        continue;
      }
      if (before.state !== here.state) lit.push(node);
      const seen = before.top + (glide === undefined ? 0 : carried(glide));
      // The same node in the same place glides on as it was; one drawn anew carries on from where
      // its last one was seen.
      if (Math.abs(seen - here.top) < 1) continue;
      if (before.node === node && Math.abs(before.top - here.top) < 1) continue;
      travel.push({ key, node, by: seen - here.top });
    }
    if (moves) {
      const far = travel.some((each) => Math.abs(each.by) > window.innerHeight);
      if (far) {
        for (const glide of glides.current.values()) glide.animation.cancel();
        glides.current.clear();
        host.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: MOTION.duration.base,
          easing: MOTION.easing.out,
        });
      } else {
        const ground = groundOf(host);
        for (const { key, node, by } of travel) {
          glides.current.get(key)?.animation.cancel();
          glides.current.set(key, { animation: glideFrom(node, by, ground), from: by, node });
        }
        for (const node of arrived) {
          const key = keyOf(node);
          glides.current.set(key, { animation: arrive(node), from: RISE_PX, node });
        }
        for (const [key, before] of stood.current)
          if (!now.has(key) && !before.folded) {
            const glide = glides.current.get(key);
            fadeWhereItStood(host, before, glide === undefined ? 0 : carried(glide));
          }
      }
      for (const node of lit) flash(node);
    }
    for (const [key, glide] of glides.current)
      if (!now.has(key) || glide.animation.playState === "finished") glides.current.delete(key);
    stood.current = now;
    primed.current = true;
  });
  // A lane's rest folding open or shut moves what stands under it with no render of the list's:
  // once it stands still, where everything stands is measured again, so the next change glides
  // from there and not from where it stood before the fold. What takes the focus is kept, for a
  // row that moves to keep it.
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
          const glide = glides.current.get(key);
          const top = rect.top - box.top - (glide?.node === before.node ? carried(glide) : 0);
          return [[key, { ...before, top, left: rect.left - box.left }]];
        }),
      );
    };
    const focus = (event: FocusEvent) => {
      focused.current = event.target instanceof Element ? event.target : null;
    };
    host.addEventListener("transitionend", settled);
    host.addEventListener("transitioncancel", settled);
    host.addEventListener("focusin", focus);
    return () => {
      host.removeEventListener("transitionend", settled);
      host.removeEventListener("transitioncancel", settled);
      host.removeEventListener("focusin", focus);
    };
  }, [list, ready]);
}

/**
 * A row by its own key, never by its task's: a task with two changes draws two rows, and a change
 * no task carries has no task to be found by. A lane's heading by its lane.
 */
function keyOf(node: HTMLElement): string {
  return node.dataset.zeropsRow === undefined
    ? `lane:${node.dataset.zeropsLane ?? ""}`
    : `row:${node.dataset.zeropsRow}`;
}

/** How far above its place a glide carries its node now: none once it ended. */
function carried(glide: Glide): number {
  if (glide.animation.playState === "finished" || glide.animation.playState === "idle") return 0;
  const progress = glide.animation.effect?.getComputedTiming().progress;
  return progress === null || progress === undefined ? 0 : glide.from * (1 - progress);
}

/** The glide each node rides now: only its own end lowers it again. */
const riding = new WeakMap<HTMLElement, Animation>();

/**
 * Slides a node from `by` px off its place into it. Rows passing each other never show through
 * one another: a moving node rides on the list's `ground` above what stands still and above a
 * leaving row's copy, and the one rising rides over the one sinking.
 */
function glideFrom(node: HTMLElement, by: number, ground: string): Animation {
  const animation = node.animate(
    [{ transform: `translateY(${String(by)}px)` }, { transform: "none" }],
    { duration: MOTION.duration.base, easing: MOTION.easing.out },
  );
  riding.set(node, animation);
  Object.assign(node.style, {
    position: "relative",
    zIndex: by > 0 ? "2" : "1",
    backgroundColor: ground,
  });
  const land = () => {
    if (riding.get(node) !== animation) return;
    riding.delete(node);
    Object.assign(node.style, { position: "", zIndex: "", backgroundColor: "" });
  };
  animation.addEventListener("finish", land);
  animation.addEventListener("cancel", land);
  return animation;
}

/** The colour the list is drawn on: its own, else the nearest one under it. */
function groundOf(host: HTMLElement): string {
  for (let at: HTMLElement | null = host; at !== null; at = at.parentElement) {
    const colour = getComputedStyle(at).backgroundColor;
    if (colour !== "" && colour !== "transparent" && colour !== "rgba(0, 0, 0, 0)") return colour;
  }
  return "";
}

/** Fades a node in, rising into its place. */
function arrive(node: HTMLElement): Animation {
  return node.animate(
    [
      { opacity: 0, transform: `translateY(${String(RISE_PX)}px)` },
      { opacity: 1, transform: "none" },
    ],
    { duration: MOTION.duration.base, easing: MOTION.easing.out },
  );
}

/**
 * A row drawn anew where the one before it held the focus: what held it inside the old row is
 * found again at the same place inside the new one and focused, without a scroll.
 */
function refocus(was: HTMLElement, node: HTMLElement, focused: RefObject<Element | null>): void {
  const held = focused.current;
  if (held === null || held.isConnected || !was.contains(held)) return;
  const path: Array<number> = [];
  for (let at: Element = held; at !== was;) {
    const parent = at.parentElement;
    if (parent === null) return;
    path.unshift([...parent.children].indexOf(at));
    at = parent;
  }
  let found: Element | undefined = node;
  for (const index of path) found = found?.children[index];
  if (found instanceof HTMLElement) found.focus({ preventScroll: true });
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
 * A row or heading the list no longer draws: a still copy of it stands where it was seen (`by`
 * px off its place, where a glide had it) and fades out, so its place empties instead of vanishing.
 */
function fadeWhereItStood(host: HTMLElement, before: Stood, by: number): void {
  const ghost = before.node.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) return;
  ghost.removeAttribute("data-zerops-row");
  ghost.removeAttribute("data-zerops-task");
  ghost.removeAttribute("data-zerops-lane");
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: "absolute",
    top: `${String(before.top + by)}px`,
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
