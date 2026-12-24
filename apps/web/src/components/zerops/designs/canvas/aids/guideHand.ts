/**
 * The guides in a person's hand, for one design's canvas: the one pulled out of a ruler or moved,
 * the one pointed at, the one chosen (⌫ takes it away, the arrows move it, Enter types its place)
 * and the one whose place is being typed. Never the design's: what is let go is written to
 * `design.json` through the session, one change each.
 */
import { createStore, type StoreApi } from "zustand";

import type { PageGuides, Point } from "@t3tools/shared/design/model";

import { screenBox, type DesignSessionState, type DesignSessionStore } from "../../designSession";
import { layoutGuidesShown } from "./aidsShown";
import { RULER } from "./aids";

/** `x`: an upright guide, at that many pixels from its page's left; `y`: a level one. */
export type GuideAxis = "x" | "y";

/** One guide of a page, by its place in the page's list. */
export interface GuideAt {
  readonly screen: string;
  readonly axis: GuideAxis;
  readonly index: number;
}

export interface HeldGuide {
  readonly axis: GuideAxis;
  /** The guide it was before the hand took it; null for one pulled out of a ruler. */
  readonly from: GuideAt | null;
  /** The page it would stand on if let go now; null over no page or over its ruler. */
  readonly screen: string | null;
  /** Where it stands: in that page's pixels, else the world's. */
  readonly at: number;
}

export interface GuideHandState {
  readonly held: HeldGuide | null;
  readonly hovered: GuideAt | null;
  readonly chosen: GuideAt | null;
  readonly typing: GuideAt | null;
}

export type GuideHandStore = StoreApi<GuideHandState>;

const hands = new WeakMap<DesignSessionStore, GuideHandStore>();

export function guideHandOf(session: DesignSessionStore): GuideHandStore {
  let hand = hands.get(session);
  if (!hand) {
    hand = createStore<GuideHandState>()(() => ({
      held: null,
      hovered: null,
      chosen: null,
      typing: null,
    }));
    hands.set(session, hand);
  }
  return hand;
}

export const sameGuide = (a: GuideAt | null, b: GuideAt | null) =>
  a !== null && b !== null && a.screen === b.screen && a.axis === b.axis && a.index === b.index;

/** The page under a world point, the topmost. */
export function pageAt(state: DesignSessionState, world: Point): string | null {
  for (const screen of state.screens.toReversed()) {
    const box = screenBox(state, screen);
    if (
      box &&
      world.x >= box.x &&
      world.y >= box.y &&
      world.x <= box.x + box.width &&
      world.y <= box.y + box.height
    )
      return screen;
  }
  return null;
}

/** A guide's place in the page's pixels, whole. */
const whole = (value: number) => Math.round(value);

/** The page's guides with `guide` taken out. */
const without = (guides: PageGuides, guide: GuideAt): PageGuides => ({
  ...guides,
  [guide.axis]: guides[guide.axis].filter((_, index) => index !== guide.index),
});

/** Writes `change` of the pages' guides as one change of the design, which ⌘Z takes back. */
function changeGuides(
  session: DesignSessionStore,
  change: (guides: Readonly<Record<string, PageGuides>>) => Readonly<Record<string, PageGuides>>,
) {
  session
    .getState()
    .changeManifest((manifest) => ({ ...manifest, guides: change(manifest.guides) }));
}

const NONE: PageGuides = { x: [], y: [] };

/** Takes a guide away. */
export function removeGuide(session: DesignSessionStore, guide: GuideAt) {
  changeGuides(session, (guides) => ({
    ...guides,
    [guide.screen]: without(guides[guide.screen] ?? NONE, guide),
  }));
}

/** Puts a guide at `at` of its page, where it stood or on another page. */
export function placeGuide(
  session: DesignSessionStore,
  from: GuideAt | null,
  screen: string,
  axis: GuideAxis,
  at: number,
): GuideAt {
  let placed: GuideAt = { screen, axis, index: 0 };
  changeGuides(session, (guides) => {
    const next = { ...guides };
    if (from !== null) next[from.screen] = without(next[from.screen] ?? NONE, from);
    const page = next[screen] ?? NONE;
    const lines = [...page[axis]];
    // Where it stood, it keeps its place in the list: the arrows move the same guide again.
    const index = from !== null && from.screen === screen ? from.index : lines.length;
    lines.splice(index, 0, whole(at));
    next[screen] = { ...page, [axis]: lines };
    placed = { screen, axis, index };
    return next;
  });
  return placed;
}

/**
 * A guide taken in hand at a press: pulled out of a ruler (`from` null) or one of a page's. It
 * follows the pointer until let go: on a page it stands there; over its ruler, or over no page,
 * it goes.
 */
export function holdGuide(
  session: DesignSessionStore,
  stage: HTMLElement,
  press: PointerEvent,
  axis: GuideAxis,
  from: GuideAt | null,
) {
  const hand = guideHandOf(session);
  if (!layoutGuidesShown.read()) layoutGuidesShown.toggle();
  const heldAt = (event: PointerEvent): HeldGuide => {
    const state = session.getState();
    const rect = stage.getBoundingClientRect();
    const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const world = {
      x: (local.x - state.view.x) / state.view.zoom,
      y: (local.y - state.view.y) / state.view.zoom,
    };
    // Back over its ruler: let go there, it goes.
    const overRuler = axis === "x" ? local.x < state.insetLeft + RULER : local.y < RULER;
    const screen = overRuler ? null : pageAt(state, world);
    const box = screen === null ? null : screenBox(state, screen);
    return {
      axis,
      from,
      screen,
      at: box ? whole(axis === "x" ? world.x - box.x : world.y - box.y) : world[axis],
    };
  };
  hand.setState({ held: heldAt(press), chosen: from, hovered: null, typing: null });
  const move = (event: PointerEvent) => {
    if (event.pointerId !== press.pointerId) return;
    hand.setState({ held: heldAt(event) });
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== press.pointerId) return;
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    const held = event.type === "pointercancel" ? null : heldAt(event);
    if (held === null) {
      hand.setState({ held: null });
      return;
    }
    if (held.screen !== null) {
      const unmoved =
        from !== null &&
        from.screen === held.screen &&
        session.getState().manifest.guides[from.screen]?.[axis][from.index] === held.at;
      const placed = unmoved ? from : placeGuide(session, from, held.screen, axis, held.at);
      hand.setState({ held: null, chosen: placed });
      return;
    }
    if (from !== null) removeGuide(session, from);
    hand.setState({ held: null, chosen: null });
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
}
