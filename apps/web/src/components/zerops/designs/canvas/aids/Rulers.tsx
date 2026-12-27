/**
 * The rulers (⇧R) along the canvas's top and left: they count from the page in hand (the world's
 * origin with nothing chosen) and mark the chosen thing's extent. Two flat canvases drawn in the
 * same task the view changes in, nothing of React's on a pan; under the bars, which stay where
 * they are.
 */
import { useEffect, useRef } from "react";

import { useDesignSession, useDesignSessionStore, type DesignSession } from "../../designSession";
import { extentInHand, pageInHand, RULER, rulerStep } from "./aids";
import { holdGuide } from "./guideHand";
import { useRulersShown } from "./aidsShown";
import { flatCanvas, inkOf } from "./flatCanvas";

export function Rulers() {
  return useRulersShown() ? <RulerStrips /> : null;
}

/** What a ruler draws from: a change of none of these leaves it as it stands. */
const drawnFrom = (s: DesignSession) =>
  [s.view, s.viewport, s.selection, s.boxes, s.places, s.heights, s.drag, s.insetLeft] as const;

interface RulerInks {
  readonly ground: string;
  readonly edge: string;
  readonly tick: string;
  readonly number: string;
  readonly mark: string;
  readonly markGround: string;
  readonly font: string;
}

function RulerStrips() {
  const store = useDesignSessionStore();
  const insetLeft = useDesignSession((s) => s.insetLeft);
  const insetRight = useDesignSession((s) => s.insetRight);
  const top = useRef<HTMLCanvasElement>(null);
  const left = useRef<HTMLCanvasElement>(null);
  const probe = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const across = top.current;
    const down = left.current;
    const probes = probe.current;
    if (!across || !down || !probes) return;
    let inks: RulerInks;
    const readInks = () => {
      const [ground, tick, number, mark] = [...probes.children];
      inks = {
        ground: inkOf(ground ?? null, "backgroundColor"),
        edge: inkOf(ground ?? null),
        tick: inkOf(tick ?? null),
        number: inkOf(number ?? null),
        mark: inkOf(mark ?? null),
        markGround: inkOf(mark ?? null, "backgroundColor"),
        font: number
          ? `${getComputedStyle(number).fontSize} ${getComputedStyle(number).fontFamily}`
          : "11px sans-serif",
      };
    };
    readInks();
    const paint =
      (axis: "x" | "y") =>
      (context: CanvasRenderingContext2D, width: number, height: number, scale: number) => {
        const state = store.getState();
        const { view } = state;
        const zoom = view.zoom;
        const length = axis === "x" ? width : height;
        // Where the strip begins on the stage, and the page's origin it counts from.
        const start = axis === "x" ? state.insetLeft + RULER : RULER;
        const shift = axis === "x" ? view.x : view.y;
        const page = pageInHand(state);
        const stands = page === null ? undefined : state.places.get(page);
        // Pulled by another person's hand, the page's origin goes with it.
        const by = page === null ? undefined : state.pulled.get(page);
        const place = stands && by ? { x: stands.x + by.x, y: stands.y + by.y } : stands;
        const origin = place ? (axis === "x" ? place.x : place.y) : 0;
        const along = (value: number) => (origin + value) * zoom + shift - start;
        const sharp = (at: number) => Math.round(at * scale) / scale;
        context.fillStyle = inks.ground;
        context.fillRect(0, 0, width, height);
        context.fillStyle = inks.edge;
        if (axis === "x") context.fillRect(0, height - 1 / scale, width, 1 / scale);
        else context.fillRect(width - 1 / scale, 0, 1 / scale, height);
        context.font = inks.font;
        context.textBaseline = "middle";
        context.textAlign = "center";

        // The chosen thing's extent: a band, its two ends said in the mark's ink.
        const extent = extentInHand(state);
        const ends =
          extent === null
            ? null
            : axis === "x"
              ? [extent.x - origin, extent.x + extent.width - origin]
              : [extent.y - origin, extent.y + extent.height - origin];
        const spans: Array<readonly [number, number]> = [];
        const label = (text: string, at: number, ink: string) => {
          const half = context.measureText(text).width / 2 + 3;
          context.fillStyle = ink;
          if (axis === "x") {
            context.fillText(text, at, height / 2 - 2);
          } else {
            context.save();
            context.translate(width / 2 - 2, at);
            context.rotate(-Math.PI / 2);
            context.fillText(text, 0, 0);
            context.restore();
          }
          return [at - half, at + half] as const;
        };
        if (ends) {
          const [from, to] = ends.map(along) as [number, number];
          context.fillStyle = inks.markGround;
          if (axis === "x") context.fillRect(from, 0, to - from, height);
          else context.fillRect(0, from, width, to - from);
          spans.push(label(String(Math.round(ends[0]!)), from, inks.mark));
          spans.push(label(String(Math.round(ends[1]!)), to, inks.mark));
        }

        const step = rulerStep(zoom);
        const minor = step * zoom >= 100 ? step / 10 : step / 5;
        const first = Math.floor((start - shift) / zoom - origin);
        const last = (start + length - shift) / zoom - origin;
        for (let value = Math.floor(first / minor) * minor; value <= last; value += minor) {
          const at = sharp(along(value));
          const major = Math.abs(value / step - Math.round(value / step)) < 1e-6;
          const size = major ? 6 : 3;
          context.fillStyle = inks.tick;
          if (axis === "x") context.fillRect(at, height - size, 1 / scale, size);
          else context.fillRect(width - size, at, size, 1 / scale);
          if (!major) continue;
          const text = String(Math.round(value));
          const half = context.measureText(text).width / 2 + 3;
          if (spans.some(([a, b]) => at + half > a && at - half < b)) continue;
          label(text, at, inks.number);
        }
      };
    const strips = [
      flatCanvas(across, paint("x"), readInks),
      flatCanvas(down, paint("y"), readInks),
    ];
    // A press on a ruler pulls a guide out of it: the top's lies level, the left's stands upright.
    const pull = (axis: "x" | "y") => (event: PointerEvent) => {
      const stage = across.closest<HTMLElement>('[role="application"]');
      if (event.button !== 0 || !stage || !store.getState().mayEdit) return;
      event.preventDefault();
      event.stopPropagation();
      stage.focus({ preventScroll: true });
      holdGuide(store, stage, event, axis, null);
    };
    const pullLevel = pull("y");
    const pullUpright = pull("x");
    across.addEventListener("pointerdown", pullLevel);
    down.addEventListener("pointerdown", pullUpright);
    let before = drawnFrom(store.getState());
    const unsubscribe = store.subscribe((state) => {
      const now = drawnFrom(state);
      if (now.every((value, index) => value === before[index])) return;
      before = now;
      for (const strip of strips) strip.draw();
    });
    return () => {
      unsubscribe();
      across.removeEventListener("pointerdown", pullLevel);
      down.removeEventListener("pointerdown", pullUpright);
      for (const strip of strips) strip.dispose();
    };
  }, [store]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0" data-canvas-rulers>
      <div
        className="absolute top-0 border-r border-b border-border bg-background"
        style={{ left: insetLeft, width: RULER, height: RULER }}
      />
      <canvas
        className="pointer-events-auto absolute top-0"
        ref={top}
        style={{
          left: insetLeft + RULER,
          width: `calc(100% - ${String(insetLeft + RULER + insetRight)}px)`,
          height: RULER,
        }}
      />
      <canvas
        className="pointer-events-auto absolute bottom-0"
        ref={left}
        style={{
          left: insetLeft,
          top: RULER,
          width: RULER,
          height: `calc(100% - ${String(RULER)}px)`,
        }}
      />
      {/* The inks the rulers draw with, as the page's styles name them. */}
      <div className="hidden" ref={probe}>
        <span className="border-border bg-background text-border" />
        <span className="text-muted-foreground/45" />
        <span className="text-2xs text-muted-foreground tabular-nums" />
        <span className="bg-info/12 text-info" />
      </div>
    </div>
  );
}
