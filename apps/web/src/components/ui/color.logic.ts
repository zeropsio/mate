/**
 * Colours as CSS writes them, read into one sRGB value and written back in the format a person
 * picked. The OKLab matrices are Björn Ottosson's (public domain), as CSS Color 4 states them.
 */

/** sRGB channels and alpha, each 0–1. */
export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** Hue 0–360, saturation and value 0–1: the picker's area and hue strip. */
export interface Hsva {
  readonly h: number;
  readonly s: number;
  readonly v: number;
  readonly a: number;
}

export const COLOR_FORMATS = ["hex", "rgb", "hsl", "oklch"] as const;
export type ColorFormat = (typeof COLOR_FORMATS)[number];

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const round = (value: number, places: number) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

const NAMED: Readonly<Record<string, Rgba>> = {
  black: { r: 0, g: 0, b: 0, a: 1 },
  white: { r: 1, g: 1, b: 1, a: 1 },
  transparent: { r: 0, g: 0, b: 0, a: 0 },
};

/** A channel as CSS writes it: `128`, `50%`, `0.5` (when `unit` is 1). */
const channel = (text: string, unit: number): number | null => {
  const percent = text.endsWith("%");
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value)) return null;
  return percent ? value / 100 : value / unit;
};

const hue = (text: string): number | null => {
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value)) return null;
  if (text.endsWith("turn")) return value * 360;
  if (text.endsWith("rad")) return (value * 180) / Math.PI;
  if (text.endsWith("grad")) return value * 0.9;
  return value;
};

/** `rgb(1 2 3 / 50%)`, `rgba(1, 2, 3, .5)`: the function's arguments and its alpha. */
const argumentsOf = (
  text: string,
  name: RegExp,
): { readonly parts: ReadonlyArray<string>; readonly alpha: number } | null => {
  const match = new RegExp(`^${name.source}\\((.*)\\)$`, "iu").exec(text);
  if (match === null) return null;
  const [body = "", slash] = (match[1] ?? "").split("/");
  const parts = body
    .trim()
    .split(/[\s,]+/u)
    .filter((part) => part !== "");
  const commaAlpha = parts.length === 4 ? parts.pop() : undefined;
  const alphaText = slash?.trim() ?? commaAlpha;
  const alpha = alphaText === undefined ? 1 : channel(alphaText, 1);
  if (alpha === null) return null;
  return { parts, alpha: clamp(alpha) };
};

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

const oklabToRgb = (l: number, a: number, b: number, alpha: number): Rgba => {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: clamp(fromLinear(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_)),
    g: clamp(fromLinear(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_)),
    b: clamp(fromLinear(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_)),
    a: alpha,
  };
};

const rgbToOklab = ({ r, g, b }: Rgba) => {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
};

const hslToRgb = (h: number, s: number, l: number, a: number): Rgba => {
  const k = (n: number) => (n + h / 30) % 12;
  const chroma = s * Math.min(l, 1 - l);
  const f = (n: number) => l - chroma * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { r: f(0), g: f(8), b: f(4), a };
};

/** A colour a person typed or pasted: a hex with or without its `#` (`F6F1EA`), else as CSS writes it. */
export const typedColor = (input: string): string =>
  /^[\da-f]{3,8}$/iu.test(input.trim()) ? `#${input.trim()}` : input;

/** Any colour CSS writes that has one value of its own; null for `currentcolor`, a variable or nonsense. */
export function parseColor(input: string): Rgba | null {
  const text = input.trim().toLowerCase();
  const named = NAMED[text];
  if (named !== undefined) return named;
  const hex = /^#([\da-f]{3,8})$/u.exec(text)?.[1];
  if (hex !== undefined) {
    if (![3, 4, 6, 8].includes(hex.length)) return null;
    const full = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join("") : hex;
    const byte = (at: number) => Number.parseInt(full.slice(at, at + 2), 16) / 255;
    return { r: byte(0), g: byte(2), b: byte(4), a: full.length === 8 ? byte(6) : 1 };
  }
  const rgb = argumentsOf(text, /rgba?/u);
  if (rgb !== null) {
    const [r, g, b] = rgb.parts.map((part) => channel(part, 255));
    if (r == null || g == null || b == null) return null;
    return { r: clamp(r), g: clamp(g), b: clamp(b), a: rgb.alpha };
  }
  const hsl = argumentsOf(text, /hsla?/u);
  if (hsl !== null) {
    const [h, s, l] = [
      hue(hsl.parts[0] ?? ""),
      channel(hsl.parts[1] ?? "", 100),
      channel(hsl.parts[2] ?? "", 100),
    ];
    if (h === null || s === null || l === null) return null;
    return hslToRgb(((h % 360) + 360) % 360, clamp(s), clamp(l), hsl.alpha);
  }
  const oklch = argumentsOf(text, /oklch/u);
  if (oklch !== null) {
    const [l, c, h] = [
      channel(oklch.parts[0] ?? "", 1),
      channel(oklch.parts[1] ?? "", 1),
      hue(oklch.parts[2] ?? ""),
    ];
    if (l === null || c === null) return null;
    const radians = ((h ?? 0) * Math.PI) / 180;
    // `0.4` chroma is 100 % in CSS's percentage form.
    const chroma = oklch.parts[1]?.endsWith("%") ? c * 0.4 : c;
    return oklabToRgb(l, chroma * Math.cos(radians), chroma * Math.sin(radians), oklch.alpha);
  }
  const oklab = argumentsOf(text, /oklab/u);
  if (oklab !== null) {
    const [l, a, b] = oklab.parts.map((part) => channel(part, 1));
    if (l == null || a == null || b == null) return null;
    return oklabToRgb(l, a, b, oklab.alpha);
  }
  const srgb = /^color\(srgb\s+(.*)\)$/u.exec(text)?.[1];
  if (srgb !== undefined) {
    const parsed = argumentsOf(`rgb(${srgb})`, /rgb/u);
    const [r, g, b] = parsed?.parts.map((part) => channel(part, 1)) ?? [];
    if (parsed == null || r == null || g == null || b == null) return null;
    return { r: clamp(r), g: clamp(g), b: clamp(b), a: parsed.alpha };
  }
  return null;
}

/** The format a colour is written in, so an edit writes back the same kind; hex for anything else. */
export function colorFormatOf(text: string): ColorFormat {
  const lower = text.trim().toLowerCase();
  if (lower.startsWith("rgb")) return "rgb";
  if (lower.startsWith("hsl")) return "hsl";
  if (lower.startsWith("oklch")) return "oklch";
  return "hex";
}

const alphaPart = (a: number) => (a >= 1 ? "" : ` / ${round(a * 100, 0)}%`);

export function formatColor(color: Rgba, format: ColorFormat): string {
  const { r, g, b, a } = color;
  switch (format) {
    case "hex": {
      const byte = (c: number) =>
        Math.round(clamp(c) * 255)
          .toString(16)
          .padStart(2, "0");
      return `#${byte(r)}${byte(g)}${byte(b)}${a >= 1 ? "" : byte(a)}`;
    }
    case "rgb":
      return `rgb(${[r, g, b].map((c) => Math.round(clamp(c) * 255)).join(" ")}${alphaPart(a)})`;
    case "hsl": {
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (max + min) / 2;
      const s = max === min ? 0 : (max - l) / Math.min(l, 1 - l);
      return `hsl(${round(rgbToHsva(color).h, 0)} ${round(s * 100, 0)}% ${round(l * 100, 0)}%${alphaPart(a)})`;
    }
    case "oklch": {
      const lab = rgbToOklab(color);
      const c = Math.hypot(lab.a, lab.b);
      const h = c < 0.0001 ? 0 : ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
      return `oklch(${round(lab.l * 100, 1)}% ${round(c, 3)} ${round(h, 1)}${alphaPart(a)})`;
    }
  }
}

export function rgbToHsva({ r, g, b, a }: Rgba): Hsva {
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let h = 0;
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max, a };
}

export function hsvaToRgb({ h, s, v, a }: Hsva): Rgba {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return { r: f(5), g: f(3), b: f(1), a };
}

/** Two colours a person would call the same: equal to the byte. */
export function sameColor(one: Rgba, other: Rgba): boolean {
  return formatColor(one, "hex") === formatColor(other, "hex");
}

/** WCAG 2's contrast minimums at level AA: body text, and large text (24 px, or 18.66 px bold). */
export const AA_CONTRAST = { text: 4.5, large: 3 } as const;

const linear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
const luminance = ({ r, g, b }: Rgba) =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/**
 * The one contrast rule: text of a colour on a ground, its alpha laid over that ground, as WCAG 2
 * measures it (1 to 21), and whether it reaches AA for its size: `large` is 24 px and up, or
 * 18.66 px and up at weight 700.
 */
export function contrastOf(
  text: Rgba,
  ground: Rgba,
  large = false,
): { readonly ratio: number; readonly needs: number; readonly passes: boolean } {
  const over = (top: number, under: number) => top * text.a + under * (1 - text.a);
  const seen = {
    r: over(text.r, ground.r),
    g: over(text.g, ground.g),
    b: over(text.b, ground.b),
    a: 1,
  };
  const [light, dark] = [luminance(seen), luminance(ground)].toSorted((a, b) => b - a) as [
    number,
    number,
  ];
  const ratio = (light + 0.05) / (dark + 0.05);
  const needs = large ? AA_CONTRAST.large : AA_CONTRAST.text;
  // Measured to two places, as the rule is stated: 4.49 does not pass.
  return { ratio, needs, passes: Math.floor(ratio * 100) / 100 >= needs };
}

/** A ratio as people read it: `3.1 : 1`. */
export const ratioWords = (ratio: number) => `${(Math.floor(ratio * 10) / 10).toFixed(1)} : 1`;
