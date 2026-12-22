/**
 * The message box's top edge as a voice moves it, drawn over the box's own.
 */
import { smooth } from "~/zerops/voice/voiceString";

/** What stands on the box's top edge: a drawer, a tab, the crew's line, a question. */
export const ON_THE_EDGE =
  ".chat-composer-top-drawer, .chat-composer-shoulder-tab, .chat-composer-glass-shell-attached, [data-composer-crew-line], [data-chat-composer-asks]";
/** The person's voice in the edge. */
export const YOUR_INK_ALPHA = 0.74;
export const YOUR_INK_GROWS = 1.15;

export interface EdgeColors {
  readonly card: string;
  readonly page: string;
  readonly edge: string;
  readonly ink: string;
}

export interface EdgePoint {
  readonly x: number;
  readonly y: number;
}

/** A theme's colour as the page draws it, whatever colour space it is written in. */
export function rgbOf(canvas: HTMLCanvasElement, color: string): string {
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

export function edgeColorsOf(canvas: HTMLCanvasElement): EdgeColors {
  const card = rgbOf(canvas, "var(--card)");
  return {
    card: `rgb(${card})`,
    page: `rgb(${rgbOf(canvas, "var(--background)")})`,
    // The outline lies over the card, as the box's own does.
    edge: `rgb(${rgbOf(canvas, "color-mix(in srgb, var(--foreground) 12%, var(--card))")})`,
    ink: rgbOf(canvas, "var(--foreground)"),
  };
}

export function traceEdge<Point extends EdgePoint>(
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<Point>,
  at: (point: Point) => number,
) {
  points.forEach((point, index) => {
    const next = points[index + 1];
    if (next === undefined) return pen.lineTo(point.x, at(point));
    pen.quadraticCurveTo(point.x, at(point), (point.x + next.x) / 2, (at(point) + at(next)) / 2);
  });
}

/** The box's own edge, moved by a voice: the card follows it up, the page shows where it dips. */
export function drawEdgeGround(
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<EdgePoint>,
  colors: EdgeColors,
  gap: { readonly from: number; readonly to: number } | null = null,
) {
  const first = points[0]!.x;
  const last = points.at(-1)!.x;
  const fill = (color: string, at: (point: EdgePoint) => number, floor: number) => {
    pen.beginPath();
    pen.moveTo(first, floor);
    traceEdge(pen, points, at);
    pen.lineTo(last, floor);
    pen.closePath();
    pen.fillStyle = color;
    pen.fill();
  };
  // Only the still edge is covered: a phone's folded row holds its presses close under it.
  fill(colors.card, ({ y }) => Math.min(1, 0.5 + y), 1);
  fill(colors.page, ({ y }) => Math.max(0, 0.5 + y), 0);
  const line = (part: ReadonlyArray<EdgePoint>) => {
    if (part.length < 2) return;
    pen.beginPath();
    pen.moveTo(part[0]!.x, 0.5 + part[0]!.y);
    traceEdge(pen, part, ({ y }) => 0.5 + y);
    pen.strokeStyle = colors.edge;
    pen.lineWidth = 1;
    pen.stroke();
  };
  if (gap === null) return line(points);
  line(points.filter(({ x }) => x < gap.from));
  line(points.filter(({ x }) => x > gap.to));
}

/** One voice in the edge: thin where it is quiet, thicker where it is loud, its ink dying away. */
export function drawEdgeVoice<Point extends EdgePoint>(
  pen: CanvasRenderingContext2D,
  points: ReadonlyArray<Point>,
  voice: {
    readonly loud: (point: Point) => number;
    /** The ink's channels, "r g b". */
    readonly ink: string;
    readonly alpha: number;
    /** How much thicker than 1 px it grows, px. */
    readonly grows: number;
  },
) {
  const first = points[0]!.x;
  const last = points.at(-1)!.x;
  const strengths = points.map((point) => smooth(0.015, 0.34, voice.loud(point)));
  if (Math.max(...strengths) < 0.012) return;
  const across = pen.createLinearGradient(first, 0, last, 0);
  strengths.forEach((strength, index) => {
    if (index % 4 === 0 || index === strengths.length - 1)
      across.addColorStop(
        (points[index]!.x - first) / (last - first),
        `rgb(${voice.ink} / ${strength * voice.alpha})`,
      );
  });
  const half = (index: number) => (1 + voice.grows * strengths[index]!) / 2;
  pen.beginPath();
  points.forEach(({ x, y }, index) => pen.lineTo(x, 0.5 + y - half(index)));
  for (let index = points.length - 1; index >= 0; index -= 1)
    pen.lineTo(points[index]!.x, 0.5 + points[index]!.y + half(index));
  pen.closePath();
  pen.fillStyle = across;
  pen.fill();
}

/** A voice under reduced motion: a still bar at its speaker's end. */
export function drawEdgeBar(
  pen: CanvasRenderingContext2D,
  bar: { readonly from: number; readonly to: number },
  ink: string,
  alpha: number,
) {
  if (alpha < 0.01) return;
  pen.beginPath();
  pen.moveTo(bar.from, 0.5);
  pen.lineTo(bar.to, 0.5);
  pen.lineCap = "round";
  pen.lineWidth = 2;
  pen.strokeStyle = `rgb(${ink} / ${alpha})`;
  pen.stroke();
}
