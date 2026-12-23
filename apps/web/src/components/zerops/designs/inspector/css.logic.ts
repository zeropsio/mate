/**
 * CSS values the inspector draws as controls, read from what `getComputedStyle` answers and
 * written back as CSS: gradients, shadows, a filter's blur, a grid's columns.
 */

/** Splits at `separator` outside brackets: `rgb(1, 2, 3) 0%, red 100%` → two stops. */
export function splitTopLevel(text: string, separator: "," | " "): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    const splits = separator === " " ? /\s/u.test(char) : char === separator;
    if (splits && depth === 0) {
      if (current.trim() !== "") parts.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim() !== "") parts.push(current.trim());
  return parts;
}

export const GRADIENT_KINDS = ["linear", "radial", "conic"] as const;
export type GradientKind = (typeof GRADIENT_KINDS)[number];

export interface GradientStop {
  readonly color: string;
  /** 0–100, along the gradient. */
  readonly at: number;
}

export interface Gradient {
  readonly kind: GradientKind;
  /** Degrees: a linear one's direction, an angular one's start. A radial one has none. */
  readonly angle: number;
  readonly stops: ReadonlyArray<GradientStop>;
}

const DIRECTIONS: Readonly<Record<string, number>> = {
  "to top": 0,
  "to top right": 45,
  "to right top": 45,
  "to right": 90,
  "to bottom right": 135,
  "to right bottom": 135,
  "to bottom": 180,
  "to bottom left": 225,
  "to left bottom": 225,
  "to left": 270,
  "to top left": 315,
  "to left top": 315,
};

const POSITION = /^(-?[\d.]+)(%|px)?$/u;

/** The first gradient of a `background-image`; null for none, a picture or one it cannot read. */
export function readGradient(image: string): Gradient | null {
  const first = firstLayer(image);
  if (first === null) return null;
  const match = /^(?:repeating-)?(linear|radial|conic)-gradient\((.*)\)$/su.exec(first);
  if (match === null) return null;
  const kind = match[1] as GradientKind;
  const args = splitTopLevel(match[2] ?? "", ",");
  let angle = kind === "linear" ? 180 : 0;
  // Its interpolation (`in oklab`) is Tailwind's; the stops carry the colours.
  const head = (args[0] ?? "").replace(/\s+in\s+[\w-]+(\s+\w+\s+hue)?$/u, "").trim();
  const isStop =
    head !== "" &&
    !/^(to |from |at |circle|ellipse|closest|farthest|-?[\d.]+(deg|turn|rad|grad))/u.test(head) &&
    !head.startsWith("in ");
  if (!isStop) {
    args.shift();
    const degrees = /(-?[\d.]+)deg/u.exec(head)?.[1];
    const turn = /(-?[\d.]+)turn/u.exec(head)?.[1];
    if (degrees !== undefined) angle = Number(degrees);
    else if (turn !== undefined) angle = Number(turn) * 360;
    else if (kind === "linear") angle = DIRECTIONS[head] ?? 180;
  }
  const raw = args.map((arg) => {
    const tokens = splitTopLevel(arg, " ");
    const last = tokens.at(-1) ?? "";
    const position = POSITION.exec(last);
    if (position !== null && tokens.length > 1) {
      tokens.pop();
      // A second position (a hard stop) is dropped: the first one places it.
      if (POSITION.test(tokens.at(-1) ?? "") && tokens.length > 1) tokens.pop();
      return { color: tokens.join(" "), at: position[2] === "px" ? null : Number(position[1]) };
    }
    return { color: arg, at: null };
  });
  if (raw.length < 2) return null;
  const stops = raw.map((stop, index) => ({
    color: stop.color,
    at: stop.at ?? (index / (raw.length - 1)) * 100,
  }));
  return { kind, angle, stops };
}

const round = (value: number) => Math.round(value * 10) / 10;

export function writeGradient(gradient: Gradient): string {
  const stops = [...gradient.stops]
    .toSorted((a, b) => a.at - b.at)
    .map((stop) => `${stop.color} ${round(stop.at)}%`)
    .join(", ");
  switch (gradient.kind) {
    case "linear":
      return `linear-gradient(${round(gradient.angle)}deg, ${stops})`;
    case "radial":
      return `radial-gradient(circle, ${stops})`;
    case "conic":
      return `conic-gradient(from ${round(gradient.angle)}deg, ${stops})`;
  }
}

/** The top layer of a `background-image`; null for none. */
export function firstLayer(image: string): string | null {
  const trimmed = image.trim();
  if (trimmed === "" || trimmed === "none") return null;
  return splitTopLevel(trimmed, ",")[0] ?? null;
}

/** A picture layer's file: `url("assets/hero.png")` → `assets/hero.png`. */
export function readPicture(image: string): string | null {
  const layer = firstLayer(image);
  const match = layer === null ? null : /^url\((['"]?)(.*)\1\)$/su.exec(layer);
  return match?.[2] ?? null;
}

export interface Shadow {
  readonly inset: boolean;
  readonly x: number;
  readonly y: number;
  readonly blur: number;
  readonly spread: number;
  readonly color: string;
}

const PX = /^(-?[\d.]+)(px)?$/u;

/**
 * A `box-shadow`'s layers that show: the zero, see-through layers Tailwind keeps for its rings
 * are left out, so the list is what a person sees.
 */
export function readShadows(text: string): Shadow[] {
  if (text.trim() === "" || text.trim() === "none") return [];
  return splitTopLevel(text, ",").flatMap((layer) => {
    const tokens = splitTopLevel(layer, " ");
    const inset = tokens.includes("inset");
    const lengths: number[] = [];
    const colour: string[] = [];
    for (const token of tokens) {
      if (token === "inset") continue;
      const px = PX.exec(token);
      if (px !== null) lengths.push(Number(px[1]));
      else colour.push(token);
    }
    const [x = 0, y = 0, blur = 0, spread = 0] = lengths;
    const color = colour.join(" ") || "rgb(0 0 0 / 25%)";
    const seeThrough =
      /^(transparent|#0000|#00000000|rgba\([^)]*,\s*0\)|rgb\([^)]*\/\s*0%?\))$/u.test(
        color.replace(/\s+/gu, " "),
      );
    if (seeThrough || (x === 0 && y === 0 && blur === 0 && spread === 0)) return [];
    return [{ inset, x, y, blur, spread, color }];
  });
}

export function writeShadows(shadows: ReadonlyArray<Shadow>): string | null {
  if (shadows.length === 0) return null;
  return shadows
    .map(
      (shadow) =>
        `${shadow.inset ? "inset " : ""}${round(shadow.x)}px ${round(shadow.y)}px ${round(shadow.blur)}px ${round(shadow.spread)}px ${shadow.color}`,
    )
    .join(", ");
}

/** A filter's `blur()` in px; null when it has none. */
export function readBlur(filter: string): number | null {
  const match = /blur\((-?[\d.]+)px\)/u.exec(filter);
  return match === null ? null : Number(match[1]);
}

/** The filter with its blur set, taken away (null), or added; its other functions kept. */
export function writeBlur(filter: string, blur: number | null): string | null {
  const others = splitTopLevel(filter === "none" ? "" : filter, " ").filter(
    (part) => !part.startsWith("blur("),
  );
  const parts = blur === null ? others : [...others, `blur(${round(blur)}px)`];
  return parts.length === 0 ? null : parts.join(" ");
}

/** A grid's column count from `grid-template-columns` as computed: `120px 120px 120px` → 3. */
export function readColumns(template: string): number {
  if (template === "none" || template.trim() === "") return 1;
  const repeat = /^repeat\((\d+)/u.exec(template.trim());
  if (repeat !== null) return Number(repeat[1]);
  return Math.max(1, splitTopLevel(template, " ").length);
}

export const writeColumns = (count: number): string =>
  `repeat(${Math.max(1, Math.round(count))}, minmax(0, 1fr))`;
