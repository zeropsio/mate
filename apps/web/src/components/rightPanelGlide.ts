/**
 * The side panel coming and going beside the conversation as a motion, not a cut: opened, it
 * slides in from the row's end while the column it takes the room from glides to its new place;
 * closed, that column glides back over where it stood. Only transforms move, so nothing in the
 * column (the conversation's list above all) lays out again while it glides, and a glide caught
 * by the next one goes on from where it stands. Under reduced motion the panel fades in and the
 * column stands at once.
 */
import { MOTION } from "@t3tools/shared/brand";
import { createContext, use, useLayoutEffect, useRef, type RefObject } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

/**
 * Whether the panel comes and goes here by the person's own press in the conversation on view —
 * not with the page, nor as the conversation changes: its boundary's answer, current once the
 * commit that mounts or unmounts the panel has settled (`usePanelGlideAnswer`).
 */
export const PanelGlideContext = createContext<RefObject<boolean> | null>(null);

/** Which conversation the boundary drew at a commit, and whether its panel stood open there. */
export interface PanelStanding {
  readonly conversation: string | null;
  readonly open: boolean;
}

/**
 * Whether the panel came or went between two commits by a press in the conversation on view: the
 * same conversation, its panel opened or closed. A first commit, a commit that changes the
 * conversation, and a commit read again (React running its effects once more) answer no, so a
 * panel that stands open as its conversation opens is drawn in its place from the first frame.
 */
export function panelGlides(before: PanelStanding | null, now: PanelStanding): boolean {
  return (
    now.conversation !== null &&
    before?.conversation === now.conversation &&
    before.open !== now.open
  );
}

/**
 * The boundary's answer (`PanelGlideContext`, `panelGlides`), read again only when the conversation
 * or the panel's being open changes: what the opening itself sets going in the same task (the
 * design it opens saying it is shown, a measure in a layout effect) renders the boundary again
 * before the panel reads the answer, and must not take the glide away.
 */
export function usePanelGlideAnswer(
  conversation: string | null,
  open: boolean,
): RefObject<boolean> {
  const answer = useRef(false);
  const last = useRef<PanelStanding | null>(null);
  useLayoutEffect(() => {
    const now = { conversation, open };
    const before = last.current;
    // React running the effect once more for the same commit changes nothing.
    if (before?.conversation === conversation && before.open === open) return;
    answer.current = panelGlides(before, now);
    last.current = now;
  }, [conversation, open]);
  return answer;
}

/** The glide each element is in, so the next one starts where it stands. */
const glides = new WeakMap<Element, Animation>();

/** How far along x an element stands now, its glide included. */
function standsAt(element: HTMLElement): number {
  const transform = getComputedStyle(element).transform;
  return transform === "none" || transform === "" ? 0 : new DOMMatrixReadOnly(transform).m41;
}

/**
 * Glides `element` from `from` px along x to where it stands; carried on (`carry`), from wherever
 * a glide left it.
 */
function glide(element: HTMLElement, from: number, duration: number, carry = true): void {
  const running = glides.get(element);
  const start = from + (running === undefined || !carry ? 0 : standsAt(element));
  running?.cancel();
  if (Math.abs(start) < 0.5) return;
  const animation = element.animate(
    [{ transform: `translateX(${String(start)}px)` }, { transform: "none" }],
    { duration, easing: MOTION.easing.inOut },
  );
  glides.set(element, animation);
  animation.addEventListener("finish", () => {
    if (glides.get(element) === animation) glides.delete(element);
  });
}

/**
 * The row's columns that give the panel its room (they grow into what the row has) and centre
 * what they hold: each moves by half the room it gave or got back.
 */
function giversIn(row: Element, panel: Element | null): ReadonlyArray<HTMLElement> {
  return [...row.children].filter(
    (child): child is HTMLElement =>
      child !== panel &&
      child instanceof HTMLElement &&
      getComputedStyle(child).flexGrow !== "0" &&
      getComputedStyle(child).position !== "absolute",
  );
}

/**
 * While what it holds glides past its edges, the row clips them instead of scrolling to them:
 * the panel's tab strip bringing its tab into view would scroll the row sideways under the glide.
 */
const clipping = new WeakMap<HTMLElement, number>();
function clipWhile(row: Element, duration: number): void {
  if (!(row instanceof HTMLElement)) return;
  const held = clipping.get(row) ?? 0;
  if (held === 0) row.style.overflow = "clip";
  clipping.set(row, held + 1);
  setTimeout(() => {
    const left = (clipping.get(row) ?? 1) - 1;
    clipping.set(row, left);
    if (left === 0) row.style.overflow = "";
  }, duration);
}

function glideIn(panel: HTMLElement, row: Element): void {
  if (prefersReducedMotion()) {
    panel.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: MOTION.duration.base,
      easing: MOTION.easing.out,
    });
    return;
  }
  const room = panel.getBoundingClientRect().width;
  clipWhile(row, MOTION.duration.slow);
  for (const column of giversIn(row, panel)) glide(column, room / 2, MOTION.duration.slow);
  glide(panel, room, MOTION.duration.slow, false);
}

function glideOut(row: Element, room: number): void {
  if (prefersReducedMotion()) return;
  clipWhile(row, MOTION.duration.base);
  for (const column of giversIn(row, null)) glide(column, -room / 2, MOTION.duration.base);
}

/**
 * The panel's side (`PreviewPanelShell`, inline and not maximized): its mount glides it in, its
 * unmount glides its row's columns back, each only where the boundary answers that the person
 * opened or closed it here (`PanelGlideContext`).
 */
export function usePanelGlide(hostRef: RefObject<HTMLElement | null>, inline: boolean): void {
  const here = use(PanelGlideContext);
  const inlineRef = useRef(inline);
  useLayoutEffect(() => {
    inlineRef.current = inline;
  });
  useLayoutEffect(() => {
    const host = hostRef.current;
    const row = host?.parentElement ?? null;
    if (here === null || host === null || row === null) return;
    // After the commit, before the paint: the boundary has answered by then, and the panel has
    // taken its clamped width.
    queueMicrotask(() => {
      if (!here.current || !inlineRef.current || !host.isConnected) return;
      // One opening, one glide: the panel mounting again while it stays open (a sheet becoming
      // a side) stands in its place.
      here.current = false;
      glideIn(host, row);
    });
    return () => {
      // Still in the page: the room it leaves, read before it goes.
      const room = inlineRef.current ? host.getBoundingClientRect().width : 0;
      queueMicrotask(() => {
        if (here.current && room > 0 && row.isConnected) glideOut(row, room);
      });
    };
  }, [here, hostRef]);
}

/**
 * The panel taking the whole row and giving it back: maximized, it is uncovered over where its
 * sibling stood, `room` px wide; restored, the sibling glides back in from the row's start. What
 * the panel shows stands still under both.
 */
export function usePanelSpread(
  hostRef: RefObject<HTMLElement | null>,
  maximized: boolean,
  room: number,
): void {
  const was = useRef(maximized);
  const roomNow = useRef(room);
  useLayoutEffect(() => {
    roomNow.current = room;
  });
  useLayoutEffect(() => {
    const host = hostRef.current;
    const row = host?.parentElement;
    if (was.current === maximized) return;
    was.current = maximized;
    if (!host || !row || prefersReducedMotion()) return;
    if (maximized) {
      host.animate(
        [{ clipPath: `inset(0 0 0 ${String(roomNow.current)}px)` }, { clipPath: "inset(0)" }],
        { duration: MOTION.duration.slow, easing: MOTION.easing.inOut },
      );
      return;
    }
    clipWhile(row, MOTION.duration.slow);
    for (const column of giversIn(row, host)) glide(column, -roomNow.current, MOTION.duration.slow);
  }, [hostRef, maximized]);
}
