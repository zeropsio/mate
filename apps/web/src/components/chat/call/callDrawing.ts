/** Draws a call's figure: the Mate's face over the edge, then the edge with both voices in it. */
import { MATE_FACE, MATE_SHAPES, type MateShapeId } from "@t3tools/shared/brand";

import type { CallFace, CallFigure, CallFigureShape } from "~/zerops/voice/call/callFigure";
import { smooth } from "~/zerops/voice/voiceString";

import type { LineVariant } from "./lineVariants";

import {
  drawEdgeBar,
  drawEdgeGround,
  drawEdgeVoice,
  type EdgeColors,
  edgeColorsOf,
  rgbOf,
  traceEdge,
  YOUR_INK_ALPHA,
  YOUR_INK_GROWS,
} from "../voiceEdge";

/** Room over the edge for the face and its leap, and under it for the wave, px. */
export const CALL_ABOVE = 60;
export const CALL_BELOW = 14;
const STROKE = 2.6;

export interface CallColors extends EdgeColors {
  readonly dots: string;
  readonly tint: string;
  readonly face: string;
}

/** Read once per theme: a computed colour every frame would lay the page out each time. */
export function callColorsOf(canvas: HTMLCanvasElement): CallColors {
  return {
    ...edgeColorsOf(canvas),
    dots: `rgb(${rgbOf(canvas, "color-mix(in srgb, var(--foreground) 34%, var(--card))")})`,
    tint: rgbOf(canvas, "var(--mate-tint)"),
    face: `rgb(${rgbOf(canvas, "var(--zerops-mate-face-ink)")})`,
  };
}

export function callShapeOf(shape: MateShapeId, size: number, faceX: number): CallFigureShape {
  // The clover stands on its valley's edge: it sinks a little, or its lobes hang over the string.
  return {
    size,
    faceX,
    turn: MATE_SHAPES[shape].step,
    sink: shape === "clover" ? 0.075 : 0,
  };
}

function drawMouth(pen: CanvasRenderingContext2D, face: CallFace, stroke: number) {
  const x = 50 + face.eyes.dx * 0.6;
  const y = MATE_FACE.mouth.y + face.eyes.dy * 0.5;
  if (face.smile > 0.02 && face.talk < 0.6) {
    pen.globalAlpha *= smooth(0.2, 0.9, face.smile) * (1 - face.talk);
    pen.lineWidth = stroke;
    pen.beginPath();
    pen.moveTo(x - 9, y - 0.6);
    pen.quadraticCurveTo(x, y + 14.64, x + 9, y - 0.6);
    pen.stroke();
    return;
  }
  if (face.talk <= 0.02) return;
  const { open, spread, talk } = face;
  const wide = (5.8 + 4.6 * spread) * (0.94 + 0.12 * open) * talk;
  const high = (1 + 9.6 * open) * talk;
  const at = y + 1.2 * open;
  pen.globalAlpha *= smooth(0, 0.3, talk);
  pen.lineWidth = STROKE;
  pen.beginPath();
  pen.moveTo(x - wide, at - high * 0.12);
  pen.bezierCurveTo(
    x - wide * 0.82,
    at - high * 1.02,
    x + wide * 0.82,
    at - high * 1.02,
    x + wide,
    at - high * 0.12,
  );
  pen.bezierCurveTo(
    x + wide * 0.92,
    at + high * 1.16,
    x - wide * 0.92,
    at + high * 1.16,
    x - wide,
    at - high * 0.12,
  );
  pen.closePath();
  pen.fill();
  pen.stroke();
}

function drawEyes(pen: CanvasRenderingContext2D, face: CallFace, stroke: number) {
  const { eyes } = face;
  const pills = 1 - smooth(0.25, 0.8, face.arcs);
  const arcs = smooth(0.35, 0.95, face.arcs);
  const alpha = pen.globalAlpha;
  for (const centre of MATE_FACE.eyeCentres) {
    const x = centre + eyes.dx;
    if (pills > 0.01) {
      pen.globalAlpha = alpha * pills;
      pen.beginPath();
      pen.roundRect(
        x - eyes.width / 2,
        eyes.y + eyes.dy - eyes.height / 2,
        eyes.width,
        eyes.height,
        Math.min(eyes.width, eyes.height) / 2,
      );
      pen.fill();
    }
    if (arcs > 0.01) {
      const y = 47.6 + eyes.dy;
      pen.globalAlpha = alpha * arcs;
      pen.lineWidth = stroke;
      pen.beginPath();
      pen.moveTo(x - 6, y);
      pen.quadraticCurveTo(x, y - 10.2, x + 6, y);
      pen.stroke();
    }
  }
  pen.globalAlpha = alpha;
}

const bodies = new Map<string, Path2D>();
function bodyOf(outline: string): Path2D {
  const known = bodies.get(outline);
  if (known !== undefined) return known;
  const body = new Path2D(outline);
  bodies.set(outline, body);
  return body;
}

function drawFace(
  pen: CanvasRenderingContext2D,
  face: CallFace,
  look: {
    readonly shape: MateShapeId;
    readonly size: number;
    readonly colors: CallColors;
    readonly alpha: number;
  },
) {
  const unit = look.size / 100;
  const { d, origin } = MATE_SHAPES[look.shape];
  pen.save();
  pen.globalAlpha = look.alpha;
  pen.translate(face.x, face.foot);
  pen.rotate((face.tilt * Math.PI) / 180);
  pen.scale(1 - face.squash * 0.6, 1 + face.squash);
  pen.scale(unit, unit);
  pen.translate(-50, -100);
  pen.save();
  pen.translate(origin[0], origin[1]);
  pen.rotate((face.turned * Math.PI) / 180);
  pen.translate(-origin[0], -origin[1]);
  pen.fillStyle = `rgb(${look.colors.tint})`;
  pen.fill(bodyOf(d));
  pen.restore();
  pen.fillStyle = pen.strokeStyle = look.colors.face;
  pen.lineCap = pen.lineJoin = "round";
  drawEyes(pen, face, STROKE / unit);
  drawMouth(pen, face, STROKE / unit);
  pen.restore();
}

function drawDots(
  pen: CanvasRenderingContext2D,
  dots: { readonly from: number; readonly to: number },
  color: string,
) {
  pen.fillStyle = color;
  for (let x = dots.from + 5; x <= dots.to - 2; x += 7) {
    pen.beginPath();
    pen.arc(x, 0.5, 1, 0, 2 * Math.PI);
    pen.fill();
  }
}

export function drawCall(
  canvas: HTMLCanvasElement,
  figure: CallFigure,
  look: {
    readonly shape: MateShapeId;
    readonly size: number;
    readonly colors: CallColors;
    /** The wave at its loudest, px. */
    readonly height: number;
    /** Something stands on the box's edge: the string runs this far over it, and no edge is redrawn. */
    readonly over: number;
    /** A prototype of the string in its place. */
    readonly line?: LineVariant | undefined;
  },
) {
  const pen = canvas.getContext("2d");
  if (pen === null) return;
  const width = canvas.clientWidth;
  const ratio = canvas.width / Math.max(1, width);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, canvas.width, canvas.height);
  if (width === 0 || figure.isGone()) return;
  pen.setTransform(ratio, 0, 0, ratio, 0, ratio * (CALL_ABOVE - look.over));
  const { colors } = look;
  const { line } = look;
  const edge = figure.edge();
  const points = line === undefined ? figure.string(look.height) : line.points(edge, look.height);
  // The box has no width yet: its first frame comes with one.
  if (points.length < 2) return;
  // The face is cut by the string itself: it looks over whatever the edge is doing.
  pen.save();
  pen.beginPath();
  pen.moveTo(0, -CALL_ABOVE);
  pen.lineTo(0, 0.5);
  traceEdge(pen, points, ({ y }) => 0.5 + y);
  pen.lineTo(width, 0.5);
  pen.lineTo(width, -CALL_ABOVE);
  pen.closePath();
  pen.clip();
  for (const { face, alpha } of figure.faces()) drawFace(pen, face, { ...look, alpha });
  pen.restore();
  const dots = figure.dots();
  if (look.over === 0) drawEdgeGround(pen, points, colors, dots);
  if (dots !== null) drawDots(pen, dots, colors.dots);
  const bars = figure.bars();
  if (bars !== null) {
    drawEdgeBar(pen, bars.mate, colors.tint, bars.mate.strength);
    drawEdgeBar(pen, bars.you, colors.ink, YOUR_INK_ALPHA * bars.you.strength);
    return;
  }
  if (line !== undefined) return line.paint(pen, points, edge, colors, look.height);
  drawEdgeVoice(pen, points, {
    loud: ({ mate }) => mate,
    ink: colors.tint,
    alpha: 1,
    grows: 1.4,
  });
  drawEdgeVoice(pen, points, {
    loud: ({ you }) => you,
    ink: colors.ink,
    alpha: YOUR_INK_ALPHA,
    grows: YOUR_INK_GROWS,
  });
}
