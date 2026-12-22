import { type Ref, useEffect, useImperativeHandle, useRef } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import {
  createVoiceString,
  smooth,
  type VoiceString,
  type VoiceStringFrame,
  type VoiceStringPoint,
} from "~/zerops/voice/voiceString";

export interface DictationEdgeHandle {
  /** A voice is heard: draw it until it has died away. */
  readonly wake: () => void;
}

/** How far the canvas reaches over the box's edge and under it. */
const ABOVE = 12;
const BELOW = 14;
/** The wave's height in the edge, and in the box where something stands on that edge. */
const HEIGHT = 7;
const HEIGHT_INSIDE = 5;
const INSIDE = 9;
const INK_ALPHA = 0.74;
/** What stands on the box's top edge: a drawer, a tab, the crew's line, a question. */
const ON_THE_EDGE =
  ".chat-composer-top-drawer, .chat-composer-shoulder-tab, .chat-composer-glass-shell-attached, [data-composer-crew-line], [data-chat-composer-asks]";

interface EdgeColors {
  readonly card: string;
  readonly page: string;
  readonly edge: string;
  readonly ink: string;
}

/** A theme's colour as the page draws it, whatever colour space it is written in. */
function rgbOf(canvas: HTMLCanvasElement, color: string): string {
  const read = document.createElement("canvas");
  read.width = read.height = 1;
  const pen = read.getContext("2d", { willReadFrequently: true });
  if (pen === null) return "0 0 0";
  canvas.style.color = color;
  pen.fillStyle = getComputedStyle(canvas).color;
  canvas.style.color = "";
  pen.fillRect(0, 0, 1, 1);
  const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
  return `${red} ${green} ${blue}`;
}

function colorsOf(canvas: HTMLCanvasElement): EdgeColors {
  const card = rgbOf(canvas, "var(--card)");
  return {
    card: `rgb(${card})`,
    page: `rgb(${rgbOf(canvas, "var(--background)")})`,
    // The outline lies over the card, as the box's own does.
    edge: `rgb(${rgbOf(canvas, "color-mix(in srgb, var(--foreground) 12%, var(--card))")})`,
    ink: rgbOf(canvas, "var(--foreground)"),
  };
}

function trace(
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<VoiceStringPoint>,
  at: (point: VoiceStringPoint) => number,
) {
  points.forEach((point, index) => {
    const next = points[index + 1];
    if (next === undefined) return pen.lineTo(point.x, at(point));
    pen.quadraticCurveTo(point.x, at(point), (point.x + next.x) / 2, (at(point) + at(next)) / 2);
  });
}

/** The box's own edge, moved by the voice: the card follows it up, the page shows where it dips. */
function drawGround(
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<VoiceStringPoint>,
  colors: EdgeColors,
) {
  const first = points[0]!.x;
  const last = points.at(-1)!.x;
  const fill = (color: string, at: (point: VoiceStringPoint) => number, floor: number) => {
    pen.beginPath();
    pen.moveTo(first, floor);
    trace(pen, points, at);
    pen.lineTo(last, floor);
    pen.closePath();
    pen.fillStyle = color;
    pen.fill();
  };
  // Only the still edge is covered: a phone's folded row holds its presses close under it.
  fill(colors.card, ({ y }) => Math.min(1, 0.5 + y), 1);
  fill(colors.page, ({ y }) => Math.max(0, 0.5 + y), 0);
  pen.beginPath();
  pen.moveTo(first, 0.5);
  trace(pen, points, ({ y }) => 0.5 + y);
  pen.strokeStyle = colors.edge;
  pen.lineWidth = 1;
  pen.stroke();
}

function drawVoice(
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<VoiceStringPoint>,
  ink: string,
) {
  const first = points[0]!.x;
  const last = points.at(-1)!.x;
  const strengths = points.map(({ voice }) => smooth(0.015, 0.34, voice));
  if (Math.max(...strengths) < 0.012) return;
  const across = pen.createLinearGradient(first, 0, last, 0);
  strengths.forEach((strength, index) => {
    if (index % 4 === 0 || index === strengths.length - 1)
      across.addColorStop(
        (points[index]!.x - first) / (last - first),
        `rgb(${ink} / ${strength * INK_ALPHA})`,
      );
  });
  const half = (index: number) => (1 + 1.15 * strengths[index]!) / 2;
  pen.beginPath();
  points.forEach(({ x, y }, index) => pen.lineTo(x, 0.5 + y - half(index)));
  for (let index = points.length - 1; index >= 0; index -= 1)
    pen.lineTo(points[index]!.x, 0.5 + points[index]!.y + half(index));
  pen.closePath();
  pen.fillStyle = across;
  pen.fill();
}

function draw(
  canvas: HTMLCanvasElement,
  frame: VoiceStringFrame,
  colors: EdgeColors,
  inside: boolean,
) {
  const pen = canvas.getContext("2d");
  if (pen === null) return;
  const ratio = canvas.width / Math.max(1, canvas.clientWidth);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, canvas.width, canvas.height);
  if (frame.kind === "still") return;
  pen.setTransform(ratio, 0, 0, ratio, 0, ratio * (ABOVE + (inside ? INSIDE : 0)));
  if (frame.kind === "line") {
    if (!inside) drawGround(pen, frame.points, colors);
    drawVoice(pen, frame.points, colors.ink);
    return;
  }
  pen.beginPath();
  pen.moveTo(frame.from, 0.5);
  pen.lineTo(frame.to, 0.5);
  pen.lineCap = "round";
  pen.lineWidth = 2;
  pen.strokeStyle = `rgb(${colors.ink} / ${INK_ALPHA * smooth(0.05, 0.3, frame.voice)})`;
  pen.stroke();
}

/**
 * The person's voice in the message box's top edge while they dictate. Still, the canvas is empty
 * and the box's own edge shows. Where something stands on that edge the line runs just under it,
 * and no edge is drawn over.
 */
export function DictationEdge({
  ref,
  level,
}: {
  readonly ref: Ref<DictationEdgeHandle>;
  readonly level: () => number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stringRef = useRef<VoiceString | null>(null);
  useImperativeHandle(ref, () => ({ wake: () => stringRef.current?.wake() }), []);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const colors = colorsOf(canvas);
    const footer = canvas.closest("[data-footer-composer]");
    const inside = () => footer !== null && footer.querySelector(ON_THE_EDGE) !== null;
    const size = () => {
      canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
      canvas.height = Math.round((ABOVE + BELOW) * devicePixelRatio);
    };
    size();
    const resized = new ResizeObserver(size);
    resized.observe(canvas);
    const string = createVoiceString(
      {
        now: () => performance.now(),
        requestFrame: (callback) => requestAnimationFrame(callback),
        cancelFrame: (handle) => cancelAnimationFrame(handle),
        reducedMotion: prefersReducedMotion,
      },
      {
        level,
        width: () => canvas.clientWidth,
        height: () => (inside() ? HEIGHT_INSIDE : HEIGHT),
        draw: (frame) => draw(canvas, frame, colors, inside()),
      },
    );
    stringRef.current = string;
    string.wake();
    return () => {
      stringRef.current = null;
      string.stop();
      resized.disconnect();
    };
  }, [level]);
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 z-20 w-full"
      data-dictation-edge=""
      style={{ height: ABOVE + BELOW, top: -ABOVE }}
    />
  );
}
