/**
 * The pages' guides (and their layout grids), over the pages that stand (the stage's own word,
 * `stageStands`: never before the page itself) and under the canvas's marks: one
 * flat canvas drawn in the same task the view changes in, so a pan or a zoom renders nothing of
 * React's. A guide pointed at takes the press from the canvas: it moves with the pointer, goes
 * when it is let go over its ruler or over no page, and once chosen ⌫ takes it away, the arrows
 * move it and Enter (or a double press) types its place.
 */
import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";

import { Input } from "~/components/ui/input";
import {
  GRID_ATTRIBUTE,
  gridBands,
  readGrids,
  type LayoutGrid,
} from "@t3tools/shared/design/grids";
import type { Box, NodeId, PageGuides, ScreenTree } from "@t3tools/shared/design/model";

import {
  NOTHING_SELECTED,
  screenBox,
  useDesignSessionStore,
  useScreenBox,
  type DesignSession,
  type DesignSessionStore,
} from "../../designSession";
import { hearStage, stageStanding } from "../../stage/stageStands";
import { worldPoint } from "../geometry";
import { pageInHand, RULER } from "./aids";
import { useLayoutGuidesShown } from "./aidsShown";
import { flatCanvas, inkOf } from "./flatCanvas";
import {
  guideHandOf,
  holdGuide,
  placeGuide,
  removeGuide,
  sameGuide,
  type GuideAt,
} from "./guideHand";

/** How near a guide the pointer takes it, in the stage's pixels. */
const REACH = 4;

/** What the guides are drawn from: a change of none of these leaves them as they stand. */
const drawnFrom = (s: DesignSession) =>
  [s.view, s.viewport, s.places, s.heights, s.manifest, s.screens, s.files, s.boxes] as const;

/** Each element of a page that wears grids, its body first, read once per reading of the file. */
const gridded = new WeakMap<
  ScreenTree,
  ReadonlyArray<{ node: NodeId; grids: ReadonlyArray<LayoutGrid> }>
>();
function griddedOf(tree: ScreenTree) {
  let found = gridded.get(tree);
  if (!found) {
    found = [...tree.nodes.values()].flatMap((node) => {
      const grids = readGrids(node.attributes.get(GRID_ATTRIBUTE));
      return grids.length === 0 ? [] : [{ node: node.id, grids }];
    });
    gridded.set(tree, found);
  }
  return found;
}

/** Below this many stage pixels between two lines of an even grid, it is not drawn. */
const GRID_LEAST = 6;

const NONE: PageGuides = { x: [], y: [] };

/** The guide of a page within reach of a point of the stage; null for none. */
function guideNear(state: DesignSession, local: { x: number; y: number }): GuideAt | null {
  const { view } = state;
  let best: { guide: GuideAt; far: number } | null = null;
  for (const screen of state.screens) {
    const guides = state.manifest.guides[screen];
    const box = guides ? screenBox(state, screen) : null;
    if (!guides || !box) continue;
    const left = view.x + box.x * view.zoom;
    const top = view.y + box.y * view.zoom;
    const right = left + box.width * view.zoom;
    const bottom = top + box.height * view.zoom;
    if (local.x < left - REACH || local.x > right + REACH) continue;
    if (local.y < top - REACH || local.y > bottom + REACH) continue;
    for (const axis of ["x", "y"] as const) {
      guides[axis].forEach((at, index) => {
        const far = Math.abs(
          axis === "x" ? left + at * view.zoom - local.x : top + at * view.zoom - local.y,
        );
        if (far <= REACH && (best === null || far < best.far)) {
          best = { guide: { screen, axis, index }, far };
        }
      });
    }
  }
  return (best as { guide: GuideAt } | null)?.guide ?? null;
}

export function PageAids() {
  return useLayoutGuidesShown() ? <PageAidsDrawn /> : null;
}

function PageAidsDrawn() {
  const store = useDesignSessionStore();
  const hand = guideHandOf(store);
  const canvas = useRef<HTMLCanvasElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const typing = useStore(hand, (state) => state.typing);

  useEffect(() => {
    const drawOn = canvas.current;
    const probes = probe.current;
    const stage = drawOn?.closest<HTMLElement>('[role="application"]');
    if (!drawOn || !probes || !stage) return;
    const framed = new Map<string, Readonly<Record<NodeId, Box>>>();
    let ink = "transparent";
    let band = "transparent";
    let rule = "transparent";
    let label = { ground: "transparent", words: "transparent", font: "11px sans-serif" };
    const readInks = () => {
      const [line, tag, grid] = [...probes.children];
      ink = inkOf(line ?? null);
      band = inkOf(grid ?? null, "backgroundColor");
      rule = inkOf(grid ?? null);
      label = {
        ground: inkOf(tag ?? null, "backgroundColor"),
        words: inkOf(tag ?? null),
        font: tag
          ? `${getComputedStyle(tag).fontWeight} ${getComputedStyle(tag).fontSize} ${getComputedStyle(tag).fontFamily}`
          : label.font,
      };
    };
    readInks();
    const paint = (
      context: CanvasRenderingContext2D,
      width: number,
      height: number,
      scale: number,
    ) => {
      const state = store.getState();
      const { held, chosen } = hand.getState();
      const { view } = state;
      const sharp = (at: number) => Math.round(at * scale) / scale;
      const hair = 1 / scale;
      context.font = label.font;
      context.textBaseline = "middle";
      const tagAt = (text: string, x: number, y: number) => {
        const wide = context.measureText(text).width + 8;
        context.fillStyle = label.ground;
        context.beginPath();
        context.roundRect(x, y - 8, wide, 16, 3);
        context.fill();
        context.fillStyle = label.words;
        context.fillText(text, x + 4, y + 0.5);
      };
      const line = (axis: "x" | "y", at: number, from: number, to: number, tag: string | null) => {
        const a = Math.max(0, from);
        const b = Math.min(axis === "x" ? height : width, to);
        if (b <= a) return;
        context.fillStyle = ink;
        if (axis === "x") context.fillRect(sharp(at), a, hair, b - a);
        else context.fillRect(a, sharp(at), b - a, hair);
        if (tag === null) return;
        if (axis === "x") tagAt(tag, sharp(at) + 4, Math.max(a, RULER) + 12);
        else tagAt(tag, Math.max(a, state.insetLeft + RULER) + 4, sharp(at) - 12);
      };
      // The grids first, under the guides: the page's over it whole, a frame's over its box.
      const paintGrids = (grids: ReadonlyArray<LayoutGrid>, at: Box) => {
        const left = view.x + at.x * view.zoom;
        const top = view.y + at.y * view.zoom;
        if (left + at.width * view.zoom < 0 || top + at.height * view.zoom < 0) return;
        if (left > width || top > height) return;
        for (const grid of grids) {
          if (grid.kind === "grid") {
            const step = grid.size * view.zoom;
            if (step < GRID_LEAST) continue;
            context.fillStyle = rule;
            const right = Math.min(width, left + at.width * view.zoom);
            const bottom = Math.min(height, top + at.height * view.zoom);
            const fromX = left + Math.max(0, Math.ceil(-left / step)) * step;
            const fromY = top + Math.max(0, Math.ceil(-top / step)) * step;
            for (let x = fromX; x <= right; x += step)
              context.fillRect(sharp(x), Math.max(0, top), hair, bottom - Math.max(0, top));
            for (let y = fromY; y <= bottom; y += step)
              context.fillRect(Math.max(0, left), sharp(y), right - Math.max(0, left), hair);
            continue;
          }
          context.fillStyle = band;
          for (const each of gridBands(grid, at.width, at.height)) {
            context.fillRect(
              left + each.x * view.zoom,
              top + each.y * view.zoom,
              each.width * view.zoom,
              each.height * view.zoom,
            );
          }
        }
      };
      // Nothing that lies on a page shows before the page does: the stage says which stand.
      const stands = stageStanding(store);
      for (const screen of state.screens) {
        if (!stands.has(screen)) continue;
        const tree = state.tree(screen);
        const found = tree ? griddedOf(tree) : [];
        if (found.length === 0) continue;
        const box = screenBox(state, screen);
        if (!box) continue;
        const measured = { ...framed.get(screen), ...state.boxes.get(screen) };
        for (const { node, grids } of found) {
          if (node === tree?.body) {
            paintGrids(grids, box);
            continue;
          }
          const own = measured[node];
          if (own) paintGrids(grids, { ...own, x: own.x + box.x, y: own.y + box.y });
        }
      }
      for (const screen of state.screens) {
        const guides = state.manifest.guides[screen] ?? NONE;
        if (guides.x.length + guides.y.length === 0 || !stands.has(screen)) continue;
        const box = screenBox(state, screen);
        if (!box) continue;
        const left = view.x + box.x * view.zoom;
        const top = view.y + box.y * view.zoom;
        const right = left + box.width * view.zoom;
        const bottom = top + box.height * view.zoom;
        if (right < 0 || bottom < 0 || left > width || top > height) continue;
        for (const axis of ["x", "y"] as const) {
          guides[axis].forEach((value, index) => {
            const guide = { screen, axis, index };
            if (held !== null && sameGuide(held.from, guide)) return;
            const at = (axis === "x" ? left : top) + value * view.zoom;
            const tag = sameGuide(chosen, guide) ? String(value) : null;
            if (axis === "x") line("x", at, top, bottom, tag);
            else line("y", at, left, right, tag);
          });
        }
      }
      if (held !== null) {
        const box = held.screen === null ? null : screenBox(state, held.screen);
        if (box) {
          const left = view.x + box.x * view.zoom;
          const top = view.y + box.y * view.zoom;
          if (held.axis === "x") {
            line(
              "x",
              left + held.at * view.zoom,
              top,
              top + box.height * view.zoom,
              String(held.at),
            );
          } else {
            line(
              "y",
              top + held.at * view.zoom,
              left,
              left + box.width * view.zoom,
              String(held.at),
            );
          }
        } else {
          // Over no page, or back over its ruler: it goes when let go, and is drawn faint.
          context.globalAlpha = 0.4;
          const at =
            held.axis === "x" ? view.x + held.at * view.zoom : view.y + held.at * view.zoom;
          line(held.axis, at, 0, held.axis === "x" ? height : width, null);
          context.globalAlpha = 1;
        }
      }
    };
    const drawn = flatCanvas(drawOn, paint, readInks);
    // The frames with grids on the page in hand, as its live frame measures them: asked again at
    // each change it draws.
    let asked = "";
    const askFrames = (state: DesignSession) => {
      const screen = pageInHand(state);
      const tree = screen === null ? null : state.tree(screen);
      const key = screen === null ? "" : `${screen}\u0000${String(state.drawn.get(screen) ?? 0)}`;
      if (key === asked) return;
      asked = key;
      const port = screen === null ? null : state.frame(screen);
      const nodes = tree
        ? griddedOf(tree).flatMap(({ node }) => (node === tree.body ? [] : [node]))
        : [];
      if (screen === null || !port || nodes.length === 0) return;
      void port.looks(nodes).then((looks) => {
        framed.set(screen, Object.fromEntries(looks.map((look) => [look.node, look.box])));
        drawn.draw();
      });
    };
    askFrames(store.getState());
    let before = drawnFrom(store.getState());
    const unsubscribe = store.subscribe((state, previous) => {
      const now = drawnFrom(state);
      askFrames(state);
      // Something else chosen, by any hand (a press, Tab, the layers): the guide is let go.
      if (
        state.selection !== previous.selection &&
        state.selection.kind !== "none" &&
        hand.getState().chosen !== null
      ) {
        hand.setState({ chosen: null, typing: null });
      }
      if (now.every((value, index) => value === before[index])) return;
      before = now;
      drawn.draw();
    });
    // A page that comes brings what lies on it in the same frame.
    const unstood = hearStage(store, () => drawn.draw());
    const unheard = hand.subscribe((now, then) => {
      if (now.held !== then.held || now.chosen !== then.chosen) drawn.draw();
      if (now.hovered !== then.hovered || now.held !== then.held) {
        const guide = now.held ?? now.hovered;
        stage.style.cursor = guide === null ? "" : guide.axis === "x" ? "ew-resize" : "ns-resize";
      }
    });

    const localOf = (event: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const takes = () => {
      const state = store.getState();
      return (
        state.mayEdit && (state.tool === "move" || state.tool === "scale") && state.drag === null
      );
    };
    const onMove = (event: PointerEvent) => {
      if (event.buttons !== 0 || hand.getState().held !== null) return;
      const hovered = takes() ? guideNear(store.getState(), localOf(event)) : null;
      if (!sameGuide(hovered, hand.getState().hovered) && (hovered ?? hand.getState().hovered))
        hand.setState({ hovered });
    };
    const onPress = (event: PointerEvent) => {
      if (event.button !== 0 || event.pointerType === "touch" || !takes()) return;
      // A handle or a name on the canvas is nearer the hand than a line under it.
      if ((event.target as Element).closest("[data-handle], [data-screen-title]")) return;
      const guide = guideNear(store.getState(), localOf(event));
      if (guide === null) return;
      event.preventDefault();
      event.stopPropagation();
      store.getState().select(NOTHING_SELECTED);
      stage.focus({ preventScroll: true });
      if (event.detail >= 2) {
        hand.setState({ chosen: guide, typing: guide, hovered: null });
        return;
      }
      holdGuide(store, stage, event, guide.axis, guide);
    };
    // A press anywhere else lets the chosen guide go; one on a guide chooses it again.
    const onPressAnywhere = (event: PointerEvent) => {
      const { chosen, typing } = hand.getState();
      if (chosen === null && typing === null) return;
      if ((event.target as Element | null)?.closest?.("[data-guide-field]")) return;
      hand.setState({ chosen: null, typing: null });
    };
    const onKey = (event: KeyboardEvent) => {
      const { chosen, typing } = hand.getState();
      if (chosen === null || typing !== null || event.target !== stage) return;
      const step = event.shiftKey ? 10 : 1;
      const nudge =
        chosen.axis === "x"
          ? { ArrowLeft: -step, ArrowRight: step }[event.key]
          : { ArrowUp: -step, ArrowDown: step }[event.key];
      if (event.key === "Backspace" || event.key === "Delete") {
        removeGuide(store, chosen);
        hand.setState({ chosen: null });
      } else if (event.key === "Escape") {
        hand.setState({ chosen: null });
      } else if (event.key === "Enter") {
        hand.setState({ typing: chosen });
      } else if (nudge !== undefined) {
        const at = store.getState().manifest.guides[chosen.screen]?.[chosen.axis][chosen.index];
        if (at === undefined) return;
        hand.setState({
          chosen: placeGuide(store, chosen, chosen.screen, chosen.axis, at + nudge),
        });
      } else {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    stage.addEventListener("pointermove", onMove, true);
    stage.addEventListener("pointerdown", onPress, true);
    document.addEventListener("pointerdown", onPressAnywhere, true);
    stage.addEventListener("keydown", onKey, true);
    return () => {
      unsubscribe();
      unheard();
      unstood();
      drawn.dispose();
      stage.style.cursor = "";
      stage.removeEventListener("pointermove", onMove, true);
      stage.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("pointerdown", onPressAnywhere, true);
      stage.removeEventListener("keydown", onKey, true);
      hand.setState({ hovered: null, chosen: null, typing: null, held: null });
    };
  }, [hand, store]);

  return (
    <>
      <canvas aria-hidden className="pointer-events-none absolute inset-0 size-full" ref={canvas} />
      {typing === null ? null : <GuideField guide={typing} key={keyOf(typing)} store={store} />}
      {/* The inks the guides draw with, as the page's styles name them. */}
      <div className="hidden" ref={probe}>
        <span className="text-annotation" />
        <span className="bg-annotation text-2xs font-medium text-stage-foreground" />
        <span className="bg-annotation/10 text-annotation/25" />
      </div>
    </>
  );
}

const keyOf = (guide: GuideAt) => `${guide.screen}\u0000${guide.axis}${String(guide.index)}`;

/** Where a chosen guide stands, typed: Enter or leaving puts it there, Escape keeps it. */
function GuideField({
  guide,
  store,
}: {
  readonly guide: GuideAt;
  readonly store: DesignSessionStore;
}) {
  const hand = guideHandOf(store);
  const at = useStore(store, (s) => s.manifest.guides[guide.screen]?.[guide.axis][guide.index]);
  const box = useScreenBox(guide.screen);
  const [draft, setDraft] = useState(at === undefined ? "" : String(at));
  const field = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  if (at === undefined || box === null) return null;
  const done = (keep: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const value = Number.parseFloat(draft);
    const chosen =
      keep && Number.isFinite(value) && value !== at
        ? placeGuide(store, guide, guide.screen, guide.axis, value)
        : guide;
    const stage = field.current?.closest<HTMLElement>('[role="application"]');
    hand.setState({ typing: null, chosen });
    stage?.focus({ preventScroll: true });
  };
  // At the guide's own end of its page, beside the line: where its figure stands while chosen.
  const spot = guide.axis === "x" ? worldPoint(box.x + at, box.y) : worldPoint(box.x, box.y + at);
  return (
    <div
      className="pointer-events-auto absolute top-0 left-0"
      data-canvas-chrome="design"
      data-guide-field
      ref={field}
      style={spot}
    >
      <div
        className={`w-18 ${guide.axis === "x" ? "translate-x-1 translate-y-1" : "translate-x-1 -translate-y-9"}`}
      >
        <Input
          aria-label={
            guide.axis === "x" ? "Guide, from the page's left" : "Guide, from the page's top"
          }
          autoFocus
          font="mono"
          inputMode="decimal"
          onBlur={() => done(true)}
          onChange={(event) => setDraft(event.target.value)}
          // The whole place is chosen as it opens: what is typed takes its place.
          onFocus={(event) => event.target.select()}
          onKeyDown={(event) => {
            if (event.key === "Enter") done(true);
            if (event.key === "Escape") {
              event.stopPropagation();
              done(false);
            }
          }}
          size="sm"
          spellCheck={false}
          value={draft}
        />
      </div>
    </div>
  );
}
