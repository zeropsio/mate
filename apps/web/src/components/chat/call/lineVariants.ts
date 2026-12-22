/**
 * Prototypes of the string in the box's edge: five other ways to draw both voices, over the same
 * figure and the same sound. None of them ships; the one that is picked takes the string's place.
 */
import type { CallFigure } from "~/zerops/voice/call/callFigure";
import { smooth } from "~/zerops/voice/voiceString";

import { drawEdgeVoice, type EdgeColors, traceEdge, YOUR_INK_ALPHA } from "../voiceEdge";

export type LineId = "wave" | "silk" | "light" | "hills" | "ticks";

type Edge = ReturnType<CallFigure["edge"]>;

export interface LinePoint {
  readonly x: number;
  readonly y: number;
  readonly mate: number;
  readonly you: number;
}

interface Inks extends EdgeColors {
  readonly tint: string;
}

export interface LineVariant {
  /** Seconds a sound needs until nothing of it is left on the edge. */
  readonly tail: number;
  /** The edge itself: the face is cut by it and the card follows it. */
  readonly points: (edge: Edge, height: number) => ReadonlyArray<LinePoint>;
  readonly paint: (
    pen: CanvasRenderingContext2D,
    points: ReadonlyArray<LinePoint>,
    edge: Edge,
    inks: Inks,
    height: number,
  ) => void;
}

const TAU = 2 * Math.PI;

/** How strong each voice is at `x`, having run there at `speed` px a second. */
const voicesAt = (edge: Edge, x: number, speed: number, reach: number, soft: boolean) => {
  const fromMate = Math.abs(x - edge.from);
  const fromYou = Math.max(0, edge.until - x);
  const mate = (soft ? edge.softMate : edge.mate)(fromMate / speed);
  const you = (soft ? edge.softYou : edge.you)(fromYou / speed);
  const fades = (from: number) => Math.exp(-from / (edge.length * reach));
  const taper = edge.taper(x);
  return {
    fromMate,
    fromYou,
    mate: mate * fades(fromMate) * edge.free(x) * taper,
    you: you * fades(fromYou) * (0.25 + 0.75 * edge.free(x)) * taper,
  };
};

const along = (edge: Edge, at: (x: number) => Omit<LinePoint, "x">, step = 2) => {
  const points: LinePoint[] = [];
  for (let x = edge.first; x <= edge.width - edge.first; x += step) {
    const point = at(x);
    points.push(
      edge.still
        ? { x, y: 0, mate: 0, you: 0 }
        : { x, ...point, mate: Math.max(point.mate, edge.called(x)) },
    );
  }
  return points;
};

const inkIn = (
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<LinePoint>,
  inks: Inks,
  grows: number,
) => {
  drawEdgeVoice(pen, points, { loud: ({ mate }) => mate, ink: inks.tint, alpha: 1, grows });
  drawEdgeVoice(pen, points, {
    loud: ({ you }) => you,
    ink: inks.ink,
    alpha: YOUR_INK_ALPHA,
    grows: grows * 0.85,
  });
};

/** Ink that lies along the edge as strong as the voice there. */
const across = (
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<LinePoint>,
  ink: string,
  strength: (point: LinePoint) => number,
) => {
  const first = points[0]!.x;
  const last = points.at(-1)!.x;
  const paint = pen.createLinearGradient(first, 0, last, 0);
  const stops = Math.min(48, points.length - 1);
  for (let stop = 0; stop <= stops; stop += 1) {
    const point = points[Math.round((stop / stops) * (points.length - 1))]!;
    paint.addColorStop(
      (point.x - first) / (last - first),
      `rgb(${ink} / ${Math.min(1, Math.max(0, strength(point))).toFixed(3)})`,
    );
  }
  return paint;
};

const strengthOf = (value: number) => smooth(0.01, 0.42, value);
const loudest = (points: ReadonlyArray<LinePoint>, who: "mate" | "you") =>
  points.reduce((most, point) => Math.max(most, point[who]), 0);

/** One long, slow swell in place of the ripple. */
const wave: LineVariant = {
  tail: 3.6,
  points: (edge, height) => {
    const long = Math.min(230, Math.max(150, edge.width * 0.32));
    const turn = TAU / long;
    return along(edge, (x) => {
      const { mate, you, fromMate, fromYou } = voicesAt(edge, x, 360, 0.8, true);
      const y =
        mate * Math.sin(turn * fromMate - TAU * 0.85 * edge.time) +
        you * Math.sin(turn * fromYou - TAU * 0.85 * edge.time + 1.1);
      return { y: y * height * 0.95, mate, you };
    });
  },
  paint: (pen, points, _edge, inks) => inkIn(pen, points, inks, 1),
};

/** Fine threads that lie in one line in silence and part as a voice runs through them. */
const THREADS = [
  { long: 0.4, pace: 0.62, phase: 0, high: 1 },
  { long: 0.33, pace: 0.8, phase: 1.3, high: 0.8 },
  { long: 0.29, pace: 0.7, phase: 2.7, high: 1.05 },
  { long: 0.46, pace: 0.5, phase: 4.1, high: 0.9 },
  { long: 0.25, pace: 0.9, phase: 5.2, high: 0.62 },
] as const;
const silk: LineVariant = {
  tail: 3.6,
  points: (edge) =>
    along(
      edge,
      (x) => {
        const { mate, you } = voicesAt(edge, x, 380, 0.85, true);
        return { y: 0, mate, you };
      },
      4,
    ),
  paint: (pen, points, edge, inks, height) => {
    const wide = Math.max(420, edge.width);
    for (const who of ["mate", "you"] as const) {
      if (loudest(points, who) < 0.01) continue;
      const ink = who === "mate" ? inks.tint : inks.ink;
      pen.strokeStyle = across(
        pen,
        points,
        ink,
        (point) => strengthOf(point[who]) * (who === "mate" ? 0.8 : 0.5),
      );
      pen.lineWidth = 0.9;
      for (const { long, pace, phase, high } of THREADS) {
        const turn = TAU / (wide * long);
        pen.beginPath();
        traceEdge(pen, points, (point) => {
          const from = who === "mate" ? Math.abs(point.x - edge.from) : edge.until - point.x;
          return (
            0.5 +
            point[who] *
              high *
              height *
              1.1 *
              Math.sin(turn * from - TAU * pace * edge.time + phase)
          );
        });
        pen.stroke();
      }
    }
  },
};

/** The edge keeps still and the voice runs through it as light. */
const GLOW = [
  { wide: 22, alpha: 0.045 },
  { wide: 14, alpha: 0.06 },
  { wide: 8, alpha: 0.09 },
  { wide: 4, alpha: 0.16 },
  { wide: 1.6, alpha: 1 },
] as const;
const light: LineVariant = {
  tail: 2.6,
  points: (edge) =>
    along(
      edge,
      (x) => {
        const { mate, you } = voicesAt(edge, x, 430, 0.62, false);
        return { y: 0, mate, you };
      },
      4,
    ),
  paint: (pen, points, _edge, inks) => {
    pen.lineCap = "butt";
    for (const who of ["mate", "you"] as const) {
      if (loudest(points, who) < 0.01) continue;
      const ink = who === "mate" ? inks.tint : inks.ink;
      const most = who === "mate" ? 1 : 0.7;
      for (const { wide, alpha } of GLOW) {
        pen.strokeStyle = across(pen, points, ink, (point) => {
          const loud = Math.min(1, point[who] * 1.25);
          return (
            (wide < 2 ? strengthOf(loud) : loud * loud) * alpha * (wide < 2 ? most : most * most)
          );
        });
        pen.lineWidth = wide;
        pen.beginPath();
        pen.moveTo(points[0]!.x, 0.5);
        pen.lineTo(points.at(-1)!.x, 0.5);
        pen.stroke();
      }
    }
  },
};

/** The voice draws its own outline: each word is a low hill that walks along the edge. */
const HILL = 1.7;
const hills: LineVariant = {
  tail: 5,
  points: (heard, height) => {
    const round = (loud: (ago: number) => number) => (ago: number) =>
      (loud(ago) * 2 + loud(Math.max(0, ago - 0.07)) + loud(ago + 0.07)) / 4;
    const rounded = { ...heard, mate: round(heard.mate), you: round(heard.you) };
    return along(heard, (x) => {
      const { mate, you } = voicesAt(rounded, x, 210, 0.75, false);
      return { y: -(Math.max(mate, you) ** 1.5) * height * HILL, mate, you };
    });
  },
  paint: (pen, points, _edge, inks, height) => {
    for (const who of ["mate", "you"] as const) {
      if (loudest(points, who) < 0.01) continue;
      const down = pen.createLinearGradient(0, -height * HILL, 0, 1);
      const ink = who === "mate" ? inks.tint : inks.ink;
      down.addColorStop(0, `rgb(${ink} / ${who === "mate" ? 0.42 : 0.24})`);
      down.addColorStop(1, `rgb(${ink} / 0.03)`);
      pen.fillStyle = down;
      pen.beginPath();
      pen.moveTo(points[0]!.x, 0.5);
      traceEdge(pen, points, (point) => 0.5 - point[who] ** 1.5 * height * HILL);
      pen.lineTo(points.at(-1)!.x, 0.5);
      pen.closePath();
      pen.fill();
    }
    inkIn(pen, points, inks, 0.7);
  },
};

/** Fine marks that stand up out of the edge, as a recording is drawn. */
const TICK = 5;
const ticks: LineVariant = {
  tail: 3.2,
  points: (edge) =>
    along(
      edge,
      (x) => {
        const { mate, you } = voicesAt(edge, x, 300, 0.7, false);
        return { y: 0, mate, you };
      },
      TICK,
    ),
  paint: (pen, points, _edge, inks, height) => {
    pen.lineCap = "round";
    pen.lineWidth = 1.5;
    for (const who of ["mate", "you"] as const)
      for (const point of points) {
        const loud = point[who];
        if (loud < 0.03) continue;
        const half = 0.4 + loud ** 1.4 * height * 1.15;
        const most = who === "mate" ? 0.95 : 0.6;
        pen.strokeStyle = `rgb(${who === "mate" ? inks.tint : inks.ink} / ${(smooth(0.02, 0.3, loud) * most).toFixed(2)})`;
        pen.beginPath();
        pen.moveTo(point.x, 0.5 - half);
        pen.lineTo(point.x, 0.5 + half);
        pen.stroke();
      }
  },
};

export const LINE_VARIANTS: Readonly<Record<LineId, LineVariant>> = {
  wave,
  silk,
  light,
  hills,
  ticks,
};
