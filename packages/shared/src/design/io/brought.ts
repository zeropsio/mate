/**
 * Classes for content brought into a design (a page read from the web, pasted HTML, a Figma
 * file): Tailwind's words for each property, but never one that reads the design's own theme.
 * A scale class (`px-14.5`, `rounded-lg`, `font-semibold`, `text-base`) is written as its value
 * (`px-[58px]`, `rounded-[8px]`, `font-[600]`, `text-[16px]`), so a design that tunes its spacing,
 * radii or type cannot move what was brought. A value that names a variable (`var(--color-ink)`)
 * is the design's on purpose and keeps its name.
 */
import { utilitiesFor } from "../utilities.ts";

/** Tailwind's own sizes for its named steps, as a design with no theme of its own has them. */
const RADII: Readonly<Record<string, string>> = {
  xs: "2px",
  sm: "4px",
  md: "6px",
  lg: "8px",
  xl: "12px",
  "2xl": "16px",
  "3xl": "24px",
  "4xl": "32px",
};
const WEIGHTS: Readonly<Record<string, string>> = {
  thin: "100",
  extralight: "200",
  light: "300",
  normal: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
  extrabold: "800",
  black: "900",
};
const LEADING: Readonly<Record<string, string>> = {
  none: "1",
  tight: "1.25",
  snug: "1.375",
  normal: "1.5",
  relaxed: "1.625",
  loose: "2",
};
const TRACKING: Readonly<Record<string, string>> = {
  tighter: "-0.05em",
  tight: "-0.025em",
  normal: "0em",
  wide: "0.025em",
  wider: "0.05em",
  widest: "0.1em",
};
const TEXT: Readonly<Record<string, string>> = {
  xs: "12px",
  sm: "14px",
  base: "16px",
  lg: "18px",
  xl: "20px",
  "2xl": "24px",
  "3xl": "30px",
  "4xl": "36px",
  "5xl": "48px",
  "6xl": "60px",
  "7xl": "72px",
  "8xl": "96px",
  "9xl": "128px",
};
const CONTAINERS: Readonly<Record<string, string>> = {
  "3xs": "256px",
  "2xs": "288px",
  xs: "320px",
  sm: "384px",
  md: "448px",
  lg: "512px",
  xl: "576px",
  "2xl": "672px",
  "3xl": "768px",
  "4xl": "896px",
  "5xl": "1024px",
  "6xl": "1152px",
  "7xl": "1280px",
};

const SPACED =
  /^(-?)((?:p|m)[xytrbl]?|gap(?:-[xy])?|w|h|size|min-[wh]|max-[wh]|top|right|bottom|left|inset(?:-[xy])?|basis|indent|leading|space-[xy]|translate-[xy]|scroll-[mp][xytrbl]?)-(\d+(?:\.\d+)?|px)$/u;
const COLOURED =
  /^(bg|text|border(?:-[xytrbl])?|fill|stroke|outline|ring|decoration|accent|caret|divide|from|via|to)-(white|black)$/u;

/** One class as its value, when it is one of the theme's steps; any other as it is. */
function literal(utility: string): string {
  const spaced = SPACED.exec(utility);
  if (spaced) {
    const [, sign, prefix, step] = spaced;
    const length = step === "px" ? "1px" : `${Math.round(Number(step) * 4 * 1000) / 1000}px`;
    return `${sign}${prefix}-[${length}]`;
  }
  const rounded =
    /^(rounded(?:-(?:[trblse]|[tb][lr]|s[se]|e[se]))?)(?:-(xs|sm|md|lg|xl|2xl|3xl|4xl))?$/u.exec(
      utility,
    );
  if (rounded) return `${rounded[1]}-[${RADII[rounded[2] ?? "sm"]}]`;
  const named = /^(font|leading|tracking|text|max-w|w|min-w)-([a-z0-9]+)$/u.exec(utility);
  if (named) {
    const [, prefix, step] = named;
    const value =
      prefix === "font"
        ? WEIGHTS[step!]
        : prefix === "leading"
          ? LEADING[step!]
          : prefix === "tracking"
            ? TRACKING[step!]
            : prefix === "text"
              ? TEXT[step!]
              : CONTAINERS[step!];
    if (value) return `${prefix}-[${value}]`;
  }
  const coloured = COLOURED.exec(utility);
  if (coloured) return `${coloured[1]}-[${coloured[2] === "white" ? "#fff" : "#000"}]`;
  return utility;
}

/** A property as brought content's classes: Tailwind's words, the theme's steps as values. */
export const broughtClassesFor = (property: string, value: string): ReadonlyArray<string> =>
  value.includes("var(")
    ? utilitiesFor(property, value)
    : utilitiesFor(property, value).map(literal);
