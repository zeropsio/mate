/**
 * The effects CSS has no single property for, read from what the frame measures and written back
 * as CSS: glass (a background blur that also lifts colour), a fade (a mask that runs out to
 * transparent at one side or at the edges) and a clip by shape.
 */
import { readBlur, readGradient, splitTopLevel } from "../inspector/css.logic";

// ── Glass ────────────────────────────────────────────────────────────────────────────────────

/** Glass is a background blur with saturation: what stands behind shows blurred and vivid. */
export function readGlass(backdrop: string): number | null {
  if (!/saturate\(/u.test(backdrop)) return null;
  return readBlur(backdrop);
}

/** The backdrop filter for glass of `blur` px; null takes glass away (and any other backdrop). */
export const writeGlass = (blur: number | null): string | null =>
  blur === null ? null : `blur(${Math.round(blur)}px) saturate(1.8)`;

/** What glass also sets when it comes, each only where the element has none of its own. */
export const GLASS_TINT = "rgb(255 255 255 / 0.14)";
export const GLASS_EDGE = "inset 0 1px 0 0 rgb(255 255 255 / 0.35)";

// ── Fade ─────────────────────────────────────────────────────────────────────────────────────

export const FADE_SIDES = ["bottom", "top", "left", "right", "edges"] as const;
export type FadeSide = (typeof FADE_SIDES)[number];

export interface Fade {
  readonly side: FadeSide;
  /** Percent from the far side where the fade begins; the element is whole before it. */
  readonly from: number;
}

const ANGLE_SIDE: Readonly<Record<number, FadeSide>> = {
  180: "bottom",
  0: "top",
  270: "left",
  90: "right",
};
const SIDE_ANGLE: Readonly<Record<Exclude<FadeSide, "edges">, number>> = {
  bottom: 180,
  top: 0,
  left: 270,
  right: 90,
};

/** A mask that is one of ours: opaque, then transparent toward a side or the edges. */
export function readFade(mask: string): Fade | null {
  if (mask.trim() === "" || mask.trim() === "none" || splitTopLevel(mask, ",").length > 1)
    return null;
  const gradient = readGradient(mask);
  if (gradient === null || gradient.stops.length !== 2) return null;
  const from = gradient.stops[0]?.at ?? 0;
  if (gradient.kind === "radial") return { side: "edges", from };
  if (gradient.kind !== "linear") return null;
  const side = ANGLE_SIDE[Math.round(gradient.angle) % 360];
  return side === undefined ? null : { side, from };
}

export function writeFade(fade: Fade | null): string | null {
  if (fade === null) return null;
  const from = Math.round(Math.min(99, Math.max(0, fade.from)));
  return fade.side === "edges"
    ? `radial-gradient(closest-side, #000 ${from}%, transparent 100%)`
    : `linear-gradient(${SIDE_ANGLE[fade.side]}deg, #000 ${from}%, transparent 100%)`;
}

// ── Clip by shape ────────────────────────────────────────────────────────────────────────────

export const CLIP_SHAPES = [
  { value: "circle", label: "Circle", css: "circle(50% at 50% 50%)" },
  { value: "ellipse", label: "Ellipse", css: "ellipse(50% 50% at 50% 50%)" },
  { value: "diamond", label: "Diamond", css: "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)" },
  { value: "triangle", label: "Triangle", css: "polygon(50% 0%, 100% 100%, 0% 100%)" },
  {
    value: "hexagon",
    label: "Hexagon",
    css: "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)",
  },
  {
    value: "star",
    label: "Star",
    css: "polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)",
  },
  { value: "arch", label: "Arch", css: "inset(0% 0% 0% 0% round 50% 50% 0% 0%)" },
  {
    value: "ticket",
    label: "Notched",
    css: "polygon(0% 0%, 100% 0%, 100% 40%, 96% 50%, 100% 60%, 100% 100%, 0% 100%, 0% 60%, 4% 50%, 0% 40%)",
  },
] as const;
export type ClipShape = (typeof CLIP_SHAPES)[number]["value"];

/** Spacing and zeros as a browser writes them differ from ours: compared without either. */
const plain = (css: string) =>
  css
    .toLowerCase()
    .replaceAll(/\s+/gu, "")
    .replaceAll(/(^|[^\d.])0(px|%)/gu, "$10")
    .replace(/at50%50%/u, "");

/** The shape of ours a `clip-path` is; "custom" for any other, null for none. */
export function readClip(clip: string): ClipShape | "custom" | null {
  const trimmed = clip.trim();
  if (trimmed === "" || trimmed === "none") return null;
  return CLIP_SHAPES.find((shape) => plain(shape.css) === plain(trimmed))?.value ?? "custom";
}
