/**
 * CSS written as Tailwind: the plainest utility that sets a property to a value, and which of an
 * element's classes set the same property. A value off Tailwind's scale becomes an arbitrary value
 * (`pl-[17px]`); a property Tailwind has no utility for becomes an arbitrary property.
 */
import { extendTailwindMerge } from "tailwind-merge";

/** Tailwind 4's theme namespaces, as tailwind-merge names their scales; longest first. */
const NAMESPACES: ReadonlyArray<readonly [prefix: string, scale: string]> = [
  ["--font-weight-", "font-weight"],
  ["--inset-shadow-", "inset-shadow"],
  ["--drop-shadow-", "drop-shadow"],
  ["--text-shadow-", "text-shadow"],
  ["--breakpoint-", "breakpoint"],
  ["--perspective-", "perspective"],
  ["--container-", "container"],
  ["--tracking-", "tracking"],
  ["--leading-", "leading"],
  ["--spacing-", "spacing"],
  ["--animate-", "animate"],
  ["--radius-", "radius"],
  ["--shadow-", "shadow"],
  ["--aspect-", "aspect"],
  ["--color-", "color"],
  ["--font-", "font"],
  ["--text-", "text"],
  ["--blur-", "blur"],
  ["--ease-", "ease"],
];

/**
 * Tailwind's own size scale (`text-sm`): a theme that sets one changes a size of the scale, never
 * names a style. A style is a size with a name of its own (`--text-title`).
 */
export const isTextStyleName = (name: string): boolean =>
  !/^(?:xs|sm|base|lg|[2-9]?xl)$/u.test(name) && !name.includes("--");

/** What the classes of a design mean, its theme's own names (`text-huge`, `rounded-card`) known. */
export interface TailwindClasses {
  /** Whether a class is one of Tailwind's, by its utility: `card` and `group` are not. */
  readonly isTailwindClass: (token: string) => boolean;
  /**
   * Whether `token` sets what `utility` sets, with no variant before it: it goes when `utility`
   * comes. A longhand stays when its shorthand comes only if the shorthand does not cover it.
   */
  readonly isReplacedBy: (token: string, utility: string) => boolean;
  /**
   * How strongly a class's variants (`md:`, `max-lg:`, `min-[900px]:`) apply on a screen this wide:
   * 0 for none, more for a variant Tailwind writes later; null when one is not a width (`hover:`,
   * `dark:`) or does not apply at this width.
   */
  readonly widthStrength: (variants: string, width: number) => number | null;
  /** The design's lengths: what its rem and its spacing step are. */
  readonly lengths: DesignLengths;
  /**
   * The classes of the theme's text styles (`text-title` for `--text-title`): a value set beside
   * one departs from it and leaves it standing (`textStyles.ts`).
   */
  readonly textStyles: ReadonlySet<string>;
}

/** Tailwind 4's breakpoints, in px; a theme's `--breakpoint-*` change or add to them. */
const BREAKPOINTS: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };

const pxOf = (value: string): number | null => {
  const match = /^(-?\d*\.?\d+)(px|rem|em)?$/.exec(value.trim());
  if (!match) return null;
  return match[2] === "rem" || match[2] === "em" ? Number(match[1]) * 16 : Number(match[1]);
};

let last: { readonly theme: string | null; readonly classes: TailwindClasses } | null = null;

export const tailwindClasses = (theme: string | null): TailwindClasses => {
  if (last && last.theme === theme) return last.classes;
  const scales: Record<string, string[]> = {};
  for (const match of (theme ?? "").matchAll(/(--[a-z][\w-]*)\s*:/gi)) {
    const variable = match[1]!;
    if (variable.includes("--", 2) || variable.endsWith("-*")) continue;
    const namespace = NAMESPACES.find(([prefix]) => variable.startsWith(prefix));
    if (!namespace) continue;
    (scales[namespace[1]] ??= []).push(variable.slice(namespace[0].length));
  }
  const breakpoints = new Map(
    /--breakpoint-\*\s*:\s*initial/.test(theme ?? "") ? [] : Object.entries(BREAKPOINTS),
  );
  for (const match of (theme ?? "").matchAll(/--breakpoint-([\w-]+)\s*:\s*([^;}]+)/g)) {
    const px = pxOf(match[2]!);
    if (px !== null && match[1] !== "*") breakpoints.set(match[1]!, px);
  }
  // Tailwind writes max-width variants first (the narrowest last), then min-width ones (the widest last).
  const condition = (variant: string): { min: boolean; px: number } | null => {
    const named = breakpoints.get(variant);
    if (named !== undefined) return { min: true, px: named };
    const max = /^max-(.+)$/.exec(variant)?.[1];
    if (max !== undefined && breakpoints.has(max)) return { min: false, px: breakpoints.get(max)! };
    const arbitrary = /^(min|max)-\[(.+)\]$/.exec(variant);
    const px = arbitrary ? pxOf(arbitrary[2]!) : null;
    return arbitrary && px !== null ? { min: arbitrary[1] === "min", px } : null;
  };
  // A font size leaves `leading-*` standing: Tailwind 4 lets `leading-*` win whatever the order.
  const merge = extendTailwindMerge({
    override: { conflictingClassGroups: { "font-size": [] } },
    extend: { theme: scales },
  });
  const classes: TailwindClasses = {
    lengths: designLengths(theme),
    textStyles: new Set((scales.text ?? []).filter(isTextStyleName).map((name) => `text-${name}`)),
    isTailwindClass: (token) => {
      const utility = withoutImportant(splitVariants(token).utility);
      if (utility === "") return false;
      if (/^\[[a-z-]+:.+\]$/.test(utility)) return true;
      return merge(`${utility} ${utility}`) === utility;
    },
    isReplacedBy: (token, utility) => {
      const split = splitVariants(token);
      if (split.variants !== "") return false;
      const plain = withoutImportant(split.utility);
      if (plain === "" || plain === utility) return plain === utility;
      return !merge(`${plain} ${utility}`).split(" ").includes(plain);
    },
    widthStrength: (variants, width) => {
      let strength = 0;
      for (const variant of variants.split(":").filter((part) => part !== "")) {
        const found = condition(variant);
        if (!found) return null;
        if (found.min ? width < found.px : width >= found.px) return null;
        strength = Math.max(strength, found.min ? 200_000 + found.px : 100_000 - found.px);
      }
      return strength;
    },
  };
  last = { theme, classes };
  return classes;
};

/** Splits `md:hover:pl-4` into its variants and its utility, brackets kept whole. */
export const splitVariants = (token: string): { variants: string; utility: string } => {
  let depth = 0;
  let cut = -1;
  for (let index = 0; index < token.length; index++) {
    const char = token[index];
    if (char === "[" || char === "(") depth++;
    else if (char === "]" || char === ")") depth--;
    else if (char === ":" && depth === 0) cut = index;
  }
  return cut < 0
    ? { variants: "", utility: token }
    : { variants: token.slice(0, cut + 1), utility: token.slice(cut + 1) };
};

const withoutImportant = (utility: string) => utility.replace(/^!/, "").replace(/!$/, "");

// --- Values ------------------------------------------------------------------------------------

/** A value as an arbitrary value: spaces read as `_`, a real `_` escaped. */
export const arbitrary = (value: string) =>
  `[${value.trim().replace(/_/g, "\\_").replace(/\s+/g, "_")}]`;

/** Whether a value lists several layers: a comma outside every bracket. */
const layered = (value: string) => {
  let depth = 0;
  for (const char of value) {
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (char === "," && depth === 0) return true;
  }
  return false;
};

const numberOf = (value: string) => {
  const match = /^(-?(?:\d+\.?\d*|\.\d+))$/.exec(value.trim());
  return match ? Number(match[1]) : null;
};

/**
 * How a design's lengths become pixels and back: what its `1rem` is (its root's font size) and what
 * one spacing step is (its `--spacing`). Every length a writer puts in a design is written through
 * it, so 900 px stays 900 px whatever the design's root.
 */
export interface DesignLengths {
  /** The root's font size, in px: what `1rem` is. */
  readonly root: number;
  /** One spacing step, in px: what `p-1` is. */
  readonly step: number;
  /** A length in px, when it is one: `16px`, `1rem`, `0`. */
  readonly px: (value: string) => number | null;
}

/** A length in px with `1rem` at `root` px; a bare number only when it is 0. */
const pixelsAt = (value: string, root: number): number | null => {
  const match = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem)?$/.exec(value.trim());
  if (!match) return null;
  const number = Number(match[1]);
  if (match[2] === "rem") return number * root;
  if (match[2] === undefined && number !== 0) return null;
  return number;
};

/** The root's font size a theme sets on `html` or `:root`, in px. */
const rootOf = (theme: string): number => {
  let root = 16;
  for (const block of theme.matchAll(/(?:^|[\s,}])(?:html|:root)\s*\{([^}]*)\}/g)) {
    const size = /(?:^|[;\s])font-size\s*:\s*([^;]+)/.exec(block[1]!)?.[1]?.trim();
    if (size === undefined) continue;
    const percent = /^(\d*\.?\d+)%$/.exec(size);
    const px = percent ? (Number(percent[1]) / 100) * 16 : pixelsAt(size, 16);
    if (px !== null && px > 0) root = px;
  }
  return root;
};

let lastLengths: { readonly theme: string | null; readonly lengths: DesignLengths } | null = null;

/** The lengths of the design whose `theme.css` this is; Tailwind's own with none. */
export const designLengths = (theme: string | null): DesignLengths => {
  if (lastLengths && lastLengths.theme === theme) return lastLengths.lengths;
  const text = theme ?? "";
  const root = rootOf(text);
  const declared = /--spacing\s*:\s*([^;}]+)/.exec(text)?.[1];
  const step = (declared === undefined ? null : pixelsAt(declared, root)) ?? root / 4;
  const lengths: DesignLengths = {
    root,
    step,
    px: (value) => pixelsAt(value, root),
  };
  lastLengths = { theme, lengths };
  return lengths;
};

const TAILWIND_LENGTHS = designLengths(null);

const formatStep = (step: number) => String(Number(step.toFixed(4)));

const varName = (value: string) => /^var\(\s*(--[\w-]+)\s*\)$/.exec(value.trim())?.[1] ?? null;

/**
 * A spacing value: `16px` → `4`, `2px` → `0.5`, `1px` → `px`, `100%` → `full`, others arbitrary.
 * Negative values come back with their sign apart, for the utility to put first.
 */
const spacing = (value: string, lengths: DesignLengths): { negative: boolean; step: string } => {
  const trimmed = value.trim();
  if (trimmed === "auto") return { negative: false, step: "auto" };
  if (trimmed === "100%") return { negative: false, step: "full" };
  const variable = varName(trimmed);
  if (variable?.startsWith("--spacing-")) return { negative: false, step: variable.slice(10) };
  if (variable) return { negative: false, step: `(${variable})` };
  const px = lengths.px(trimmed);
  if (px === null) return { negative: false, step: arbitrary(trimmed) };
  const negative = px < 0;
  const size = Math.abs(px);
  if (size === 1) return { negative, step: "px" };
  // Half steps only, and only when they land on the very pixel: `p-2.5` is 8 px at a 3.2 px step.
  const step = Math.round((size / lengths.step) * 2) / 2;
  if (Math.abs(step * lengths.step - size) < 0.001) return { negative, step: formatStep(step) };
  return { negative: false, step: arbitrary(trimmed) };
};

const spaced = (prefix: string, value: string, signed: boolean, lengths: DesignLengths) => {
  const { negative, step } = spacing(value, lengths);
  if (negative && !signed) return `${prefix}-${arbitrary(value)}`;
  return `${negative ? "-" : ""}${prefix}-${step}`;
};

const NAMED_COLORS = new Set([
  "aqua",
  "black",
  "blue",
  "fuchsia",
  "gray",
  "green",
  "grey",
  "lime",
  "maroon",
  "navy",
  "olive",
  "orange",
  "purple",
  "red",
  "silver",
  "teal",
  "white",
  "yellow",
]);

export const isColorValue = (value: string) => {
  const trimmed = value.trim().toLowerCase();
  return (
    /^#[0-9a-f]{3,8}$/.test(trimmed) ||
    /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/.test(trimmed) ||
    trimmed === "transparent" ||
    trimmed === "currentcolor" ||
    NAMED_COLORS.has(trimmed) ||
    varName(trimmed)?.startsWith("--color-") === true
  );
};

/** A colour as a utility: the theme's colour by name, else the value itself. */
const color = (prefix: string, value: string) => {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  const variable = varName(trimmed);
  if (variable?.startsWith("--color-")) return `${prefix}-${variable.slice(8)}`;
  // The theme's colour at an amount: Tailwind's own `text-ink/70`.
  const amount =
    /^color-mix\(\s*in\s+oklab\s*,\s*var\(\s*--color-([\w-]+)\s*\)\s+(\d{1,3})%\s*,\s*transparent\s*\)$/u.exec(
      trimmed,
    );
  if (amount) return `${prefix}-${amount[1]}/${amount[2]}`;
  if (variable) return `${prefix}-(color:${variable})`;
  // White and black are theme colours a theme may take away (`--color-*: initial`): written as values.
  if (lower === "white") return `${prefix}-[#fff]`;
  if (lower === "black") return `${prefix}-[#000]`;
  if (lower === "transparent") return `${prefix}-transparent`;
  if (lower === "currentcolor") return `${prefix}-current`;
  if (lower === "inherit") return `${prefix}-inherit`;
  if (/^#[0-9a-f]{3,8}$/.test(lower)) return `${prefix}-[${lower}]`;
  if (/^[a-z-]+\(/.test(lower)) return `${prefix}-${arbitrary(trimmed)}`;
  return `${prefix}-[color:${trimmed.replace(/\s+/g, "_")}]`;
};

/** A length where the prefix also takes colours (`text`, `border`): typed when it is a variable. */
const length = (prefix: string, value: string) => {
  const variable = varName(value);
  if (variable) return `${prefix}-(length:${variable})`;
  return `${prefix}-${arbitrary(value)}`;
};

const lookup = (table: Readonly<Record<string, string>>, value: string): string | null =>
  table[value.trim().toLowerCase()] ?? null;

const pick = (prefix: string, table: Readonly<Record<string, string>>, value: string) => {
  const found = lookup(table, value);
  return found === null ? null : found === "" ? prefix : `${prefix}-${found}`;
};

const FONT_WEIGHTS: Record<string, string> = {
  "100": "thin",
  "200": "extralight",
  "300": "light",
  "400": "normal",
  normal: "normal",
  "500": "medium",
  "600": "semibold",
  "700": "bold",
  bold: "bold",
  "800": "extrabold",
  "900": "black",
};
const LEADINGS: Record<string, string> = {
  "1": "none",
  "1.25": "tight",
  "1.375": "snug",
  "1.5": "normal",
  "1.625": "relaxed",
  "2": "loose",
};
const TRACKINGS: Record<string, string> = {
  "-0.05em": "tighter",
  "-0.025em": "tight",
  "0": "normal",
  "0em": "normal",
  normal: "normal",
  "0.025em": "wide",
  "0.05em": "wider",
  "0.1em": "widest",
};
const DISPLAYS: Record<string, string> = {
  block: "block",
  "inline-block": "inline-block",
  inline: "inline",
  flex: "flex",
  "inline-flex": "inline-flex",
  grid: "grid",
  "inline-grid": "inline-grid",
  contents: "contents",
  table: "table",
  "flow-root": "flow-root",
  "list-item": "list-item",
  none: "hidden",
};
const POSITIONS = new Set(["static", "fixed", "absolute", "relative", "sticky"]);
const FLEX_DIRECTIONS: Record<string, string> = {
  row: "row",
  column: "col",
  "row-reverse": "row-reverse",
  "column-reverse": "col-reverse",
};
const FLEX_WRAPS: Record<string, string> = {
  wrap: "wrap",
  nowrap: "nowrap",
  "wrap-reverse": "wrap-reverse",
};
const ALIGNS: Record<string, string> = {
  "flex-start": "start",
  start: "start",
  "flex-end": "end",
  end: "end",
  center: "center",
  baseline: "baseline",
  stretch: "stretch",
};
const JUSTIFIES: Record<string, string> = {
  "flex-start": "start",
  start: "start",
  "flex-end": "end",
  end: "end",
  center: "center",
  "space-between": "between",
  "space-around": "around",
  "space-evenly": "evenly",
  stretch: "stretch",
  normal: "normal",
};
const SELF_ALIGNS: Record<string, string> = { auto: "auto", ...ALIGNS };
const CONTENT_ALIGNS: Record<string, string> = {
  ...JUSTIFIES,
  normal: "normal",
  baseline: "baseline",
};
const TEXT_ALIGNS = new Set(["left", "center", "right", "justify", "start", "end"]);
const TRANSFORMS: Record<string, string> = {
  uppercase: "uppercase",
  lowercase: "lowercase",
  capitalize: "capitalize",
  none: "normal-case",
};
const DECORATIONS: Record<string, string> = {
  underline: "underline",
  "line-through": "line-through",
  overline: "overline",
  none: "no-underline",
};
const WHITESPACES = new Set(["normal", "nowrap", "pre", "pre-line", "pre-wrap", "break-spaces"]);
const OVERFLOWS = new Set(["auto", "hidden", "clip", "visible", "scroll"]);
const BORDER_STYLES = new Set(["solid", "dashed", "dotted", "double", "hidden", "none"]);
const BLENDS = new Set([
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
  "plus-darker",
  "plus-lighter",
]);
const OBJECT_FITS = new Set(["contain", "cover", "fill", "none", "scale-down"]);
const CURSORS = new Set([
  "auto",
  "default",
  "pointer",
  "wait",
  "text",
  "move",
  "help",
  "not-allowed",
  "none",
  "progress",
  "cell",
  "crosshair",
  "grab",
  "grabbing",
  "zoom-in",
  "zoom-out",
]);

const SPACING_PREFIXES: Record<string, readonly [prefix: string, signed: boolean]> = {
  padding: ["p", false],
  "padding-top": ["pt", false],
  "padding-right": ["pr", false],
  "padding-bottom": ["pb", false],
  "padding-left": ["pl", false],
  "padding-inline": ["px", false],
  "padding-block": ["py", false],
  "padding-inline-start": ["ps", false],
  "padding-inline-end": ["pe", false],
  margin: ["m", true],
  "margin-top": ["mt", true],
  "margin-right": ["mr", true],
  "margin-bottom": ["mb", true],
  "margin-left": ["ml", true],
  "margin-inline": ["mx", true],
  "margin-block": ["my", true],
  "margin-inline-start": ["ms", true],
  "margin-inline-end": ["me", true],
  gap: ["gap", false],
  "row-gap": ["gap-y", false],
  "column-gap": ["gap-x", false],
  top: ["top", true],
  right: ["right", true],
  bottom: ["bottom", true],
  left: ["left", true],
  inset: ["inset", true],
  "inset-inline": ["inset-x", true],
  "inset-block": ["inset-y", true],
  "flex-basis": ["basis", false],
};

const SIZE_PREFIXES: Record<string, string> = {
  width: "w",
  height: "h",
  "min-width": "min-w",
  "min-height": "min-h",
  "max-width": "max-w",
  "max-height": "max-h",
};
const SIZE_WORDS: Record<string, string> = {
  auto: "auto",
  "100%": "full",
  "fit-content": "fit",
  "min-content": "min",
  "max-content": "max",
  none: "none",
};

const BORDER_SIDES: Record<string, string> = {
  "": "border",
  top: "border-t",
  right: "border-r",
  bottom: "border-b",
  left: "border-l",
  inline: "border-x",
  block: "border-y",
};
const CORNERS: Record<string, string> = {
  "border-radius": "rounded",
  "border-top-left-radius": "rounded-tl",
  "border-top-right-radius": "rounded-tr",
  "border-bottom-right-radius": "rounded-br",
  "border-bottom-left-radius": "rounded-bl",
};

/** The four sides a box shorthand's one to four values name: top, right, bottom, left. */
const sides = (value: string) => {
  const parts = value.trim().split(/\s+(?![^(]*\))/);
  const [top, right = top, bottom = top, left = right] = parts;
  return { top: top!, right: right!, bottom: bottom!, left: left!, count: parts.length };
};

const borderWidth = (prefix: string, value: string, lengths: DesignLengths) => {
  const px = lengths.px(value);
  if (px === 1) return prefix;
  if (px !== null && px >= 0 && Number.isInteger(px)) return `${prefix}-${px}`;
  return length(prefix, value);
};

const radius = (prefix: string, value: string, lengths: DesignLengths) => {
  const trimmed = value.trim();
  const variable = varName(trimmed);
  if (variable?.startsWith("--radius-")) return `${prefix}-${variable.slice(9)}`;
  const px = lengths.px(trimmed);
  if (px !== null && px >= 9999) return `${prefix}-full`;
  return `${prefix}-${arbitrary(trimmed)}`;
};

/**
 * The utilities that set `property` to `value`, plainest first. Most properties take one; a box
 * shorthand with several values (`padding: 8px 16px`) takes one per side it names. Lengths are
 * read and written at the design's own root and step. A size or a corner is the length typed; a
 * name (`text-sm`, `rounded-card`) comes only from its variable (`var(--text-sm)`).
 */
/**
 * A shadow as Tailwind reads one: each layer's colour last. A browser says it first
 * (`rgb(0 0 0 / 0.3) 0px 4px 12px`), and Tailwind's `shadow-[…]` refuses a layer so written.
 */
const shadowColourLast = (value: string): string => {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at <= value.length; at++) {
    const char = value[at];
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if ((char === "," && depth === 0) || at === value.length) {
      layers.push(value.slice(start, at).trim());
      start = at + 1;
    }
  }
  return layers
    .map((layer) => {
      const parts: ReadonlyArray<string> =
        layer.match(/[\w#.-]+\([^()]*(?:\([^()]*\)[^()]*)*\)|\S+/gu) ?? [];
      const colour = parts.findIndex(
        (part) => part !== "inset" && !/^-?[\d.]+(?:px|em|rem|%)?$/u.test(part),
      );
      if (colour === -1) return layer;
      const inset = parts.includes("inset") ? ["inset"] : [];
      const rest = parts.filter((part, index) => index !== colour && part !== "inset");
      return [...inset, ...rest, parts[colour]].join(" ");
    })
    .join(", ");
};

export const utilitiesFor = (
  property: string,
  rawValue: string,
  lengths: DesignLengths = TAILWIND_LENGTHS,
): ReadonlyArray<string> => {
  const name = property.trim().toLowerCase();
  const value = rawValue.replace(/\s*!important\s*$/i, "").trim();
  const lower = value.toLowerCase();
  const one = (utility: string | null) => [utility ?? `[${name}:${arbitrary(value).slice(1, -1)}]`];

  const spacingPrefix = SPACING_PREFIXES[name];
  if (spacingPrefix) {
    const [prefix, signed] = spacingPrefix;
    if ((name === "padding" || name === "margin") && sides(value).count > 1) {
      const box = sides(value);
      if (box.top === box.bottom && box.left === box.right) {
        return [
          spaced(`${prefix}y`, box.top, signed, lengths),
          spaced(`${prefix}x`, box.left, signed, lengths),
        ];
      }
      return [
        spaced(`${prefix}t`, box.top, signed, lengths),
        spaced(`${prefix}r`, box.right, signed, lengths),
        spaced(`${prefix}b`, box.bottom, signed, lengths),
        spaced(`${prefix}l`, box.left, signed, lengths),
      ];
    }
    if (name === "gap" && sides(value).count === 2) {
      const [row, column] = value.split(/\s+/);
      return [spaced("gap-y", row!, false, lengths), spaced("gap-x", column!, false, lengths)];
    }
    return [spaced(prefix, value, signed, lengths)];
  }

  const sizePrefix = SIZE_PREFIXES[name];
  if (sizePrefix) {
    const word = SIZE_WORDS[lower];
    if (word && !(word === "none" && !name.startsWith("max"))) return [`${sizePrefix}-${word}`];
    if (lower === "100vw" && name.includes("width")) return [`${sizePrefix}-screen`];
    if (lower === "100vh" && name.includes("height")) return [`${sizePrefix}-screen`];
    return [spaced(sizePrefix, value, false, lengths)];
  }

  if (name in CORNERS) {
    if (name === "border-radius" && sides(value).count > 1) {
      const box = sides(value);
      return [
        radius("rounded-tl", box.top, lengths),
        radius("rounded-tr", box.right, lengths),
        radius("rounded-br", box.bottom, lengths),
        radius("rounded-bl", box.left, lengths),
      ];
    }
    return [radius(CORNERS[name]!, value, lengths)];
  }

  const border = /^border(?:-(top|right|bottom|left|inline|block))?(?:-(width|color|style))?$/.exec(
    name,
  );
  if (border) {
    const prefix = BORDER_SIDES[border[1] ?? ""]!;
    const part = border[2];
    if (part === "width") return [borderWidth(prefix, value, lengths)];
    if (part === "color") return [color(prefix, value)];
    if (part === "style") {
      return border[1] === undefined && BORDER_STYLES.has(lower) ? [`border-${lower}`] : one(null);
    }
    // `border: 1px solid #e5e7eb`: a width, a style and a colour, each its own utility.
    if (lower === "none" || lower === "0") return [`${prefix}-0`];
    const out: string[] = [];
    for (const piece of value.split(/\s+(?![^(]*\))/)) {
      if (lengths.px(piece) !== null || /^(?:thin|medium|thick)$/.test(piece))
        out.push(borderWidth(prefix, piece, lengths));
      else if (BORDER_STYLES.has(piece.toLowerCase()) && border[1] === undefined)
        out.push(`border-${piece.toLowerCase()}`);
      else if (BORDER_STYLES.has(piece.toLowerCase())) return one(null);
      else out.push(color(prefix, piece));
    }
    return out.length > 0 ? out : one(null);
  }

  switch (name) {
    case "color":
      return [color("text", value)];
    case "background-color":
      return [color("bg", value)];
    case "background-image":
      if (lower === "none") return ["bg-none"];
      // Tailwind cannot tell what `bg-[a, b]` sets when it has more than one layer: it is named.
      return [`bg-${arbitrary(layered(value) ? `image:${value}` : value)}`];
    case "background":
      if (isColorValue(value)) return [color("bg", value)];
      if (
        /^(?:url|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/i.test(value) &&
        !/\)\s+\S/.test(value)
      ) {
        return [`bg-${arbitrary(value)}`];
      }
      return one(null);
    case "fill":
      return [color("fill", value)];
    case "stroke":
      return [color("stroke", value)];
    case "stroke-width": {
      const number = numberOf(value);
      return [
        number !== null && Number.isInteger(number) && number >= 0
          ? `stroke-${number}`
          : length("stroke", value),
      ];
    }
    case "outline-color":
      return [color("outline", value)];
    case "text-decoration-color":
      return [color("decoration", value)];
    case "font-size": {
      const variable = varName(value);
      if (variable?.startsWith("--text-")) return [`text-${variable.slice(7)}`];
      return [length("text", value)];
    }
    case "font-weight":
      return [pick("font", FONT_WEIGHTS, value) ?? `font-${arbitrary(value)}`];
    case "font-family": {
      const variable = varName(value);
      if (variable?.startsWith("--font-")) return [`font-${variable.slice(7)}`];
      // Said as a family by name: a bare `font-[…]` could be a weight, so it neither replaces a
      // theme's font class (`font-display`) nor surely wins over it.
      return [`font-${arbitrary(value).replace(/^\[/u, "[family-name:")}`];
    }
    case "font-style":
      return one(lower === "italic" ? "italic" : lower === "normal" ? "not-italic" : null);
    case "-webkit-font-smoothing":
      return one(
        lower === "antialiased" ? "antialiased" : lower === "auto" ? "subpixel-antialiased" : null,
      );
    case "line-height": {
      const named = lookup(LEADINGS, value);
      if (named) return [`leading-${named}`];
      if ((lengths.px(value) ?? 0) > 0) return [spaced("leading", value, false, lengths)];
      return [`leading-${arbitrary(value)}`];
    }
    case "letter-spacing":
      return [pick("tracking", TRACKINGS, value) ?? `tracking-${arbitrary(value)}`];
    case "text-align":
      return one(TEXT_ALIGNS.has(lower) ? `text-${lower}` : null);
    case "text-transform":
      return one(lookup(TRANSFORMS, value));
    case "text-decoration":
    case "text-decoration-line":
      return one(lookup(DECORATIONS, value));
    case "white-space":
      return one(WHITESPACES.has(lower) ? `whitespace-${lower}` : null);
    case "opacity": {
      const percent = lower.endsWith("%") ? numberOf(lower.slice(0, -1)) : numberOf(lower);
      const scaled = percent === null ? null : lower.endsWith("%") ? percent : percent * 100;
      if (
        scaled !== null &&
        Number.isInteger(Number(scaled.toFixed(6))) &&
        scaled >= 0 &&
        scaled <= 100
      ) {
        return [`opacity-${Math.round(scaled)}`];
      }
      return [`opacity-${arbitrary(value)}`];
    }
    case "display":
      return one(lookup(DISPLAYS, value));
    case "position":
      return one(POSITIONS.has(lower) ? lower : null);
    case "visibility":
      return one(
        lower === "visible"
          ? "visible"
          : lower === "hidden"
            ? "invisible"
            : lower === "collapse"
              ? "collapse"
              : null,
      );
    case "flex-direction":
      return one(pick("flex", FLEX_DIRECTIONS, value));
    case "flex-wrap":
      return one(pick("flex", FLEX_WRAPS, value));
    case "align-items":
      return one(pick("items", ALIGNS, value));
    case "justify-content":
      return one(pick("justify", JUSTIFIES, value));
    case "align-self":
      return one(pick("self", SELF_ALIGNS, value));
    case "align-content":
      return one(pick("content", CONTENT_ALIGNS, value));
    case "flex": {
      const flex: Record<string, string> = {
        "1": "1",
        "1 1 0%": "1",
        "1 1 0": "1",
        auto: "auto",
        "1 1 auto": "auto",
        initial: "initial",
        "0 1 auto": "initial",
        none: "none",
      };
      return [pick("flex", flex, value.replace(/\s+/g, " ")) ?? `flex-${arbitrary(value)}`];
    }
    case "flex-grow": {
      const number = numberOf(value);
      return [
        number === 1
          ? "grow"
          : number !== null && Number.isInteger(number)
            ? `grow-${number}`
            : `grow-${arbitrary(value)}`,
      ];
    }
    case "flex-shrink": {
      const number = numberOf(value);
      return [
        number === 1
          ? "shrink"
          : number !== null && Number.isInteger(number)
            ? `shrink-${number}`
            : `shrink-${arbitrary(value)}`,
      ];
    }
    case "grid-template-columns":
    case "grid-template-rows": {
      const prefix = name.endsWith("columns") ? "grid-cols" : "grid-rows";
      const repeat = /^repeat\(\s*(\d+)\s*,\s*minmax\(\s*0(?:px)?\s*,\s*1fr\s*\)\s*\)$/.exec(lower);
      if (repeat) return [`${prefix}-${repeat[1]}`];
      if (lower === "none") return [`${prefix}-none`];
      return [`${prefix}-${arbitrary(value)}`];
    }
    case "grid-column":
    case "grid-row": {
      const prefix = name === "grid-column" ? "col" : "row";
      const span = /^span\s+(\d+)\s*\/\s*span\s+\1$/.exec(lower);
      if (span) return [`${prefix}-span-${span[1]}`];
      return [`${prefix}-${arbitrary(value)}`];
    }
    case "overflow":
    case "overflow-x":
    case "overflow-y":
      return one(OVERFLOWS.has(lower) ? `${name}-${lower}` : null);
    case "z-index": {
      const number = numberOf(value);
      if (lower === "auto") return ["z-auto"];
      if (number !== null && Number.isInteger(number))
        return [number < 0 ? `-z-${-number}` : `z-${number}`];
      return [`z-${arbitrary(value)}`];
    }
    case "box-shadow":
      return [lower === "none" ? "shadow-none" : `shadow-${arbitrary(shadowColourLast(value))}`];
    case "filter":
    case "backdrop-filter": {
      const prefix = name === "filter" ? "" : "backdrop-";
      if (lower === "none") return [`${prefix}filter-none`];
      const blur = /^blur\(\s*([^)]+?)\s*\)$/.exec(lower);
      if (blur) return [`${prefix}blur-${arbitrary(blur[1]!)}`];
      return one(null);
    }
    case "mix-blend-mode":
      return one(BLENDS.has(lower) ? `mix-blend-${lower}` : null);
    case "rotate": {
      const degrees = /^(-?\d+)deg$/.exec(lower);
      if (degrees) {
        const number = Number(degrees[1]);
        return [number < 0 ? `-rotate-${-number}` : `rotate-${number}`];
      }
      return [`rotate-${arbitrary(value)}`];
    }
    case "cursor":
      return one(CURSORS.has(lower) ? `cursor-${lower}` : null);
    case "object-fit":
      return one(OBJECT_FITS.has(lower) ? `object-${lower}` : null);
    case "aspect-ratio": {
      const compact = lower.replace(/\s+/g, "");
      if (compact === "1/1" || compact === "1") return ["aspect-square"];
      if (compact === "16/9") return ["aspect-video"];
      if (compact === "auto") return ["aspect-auto"];
      return [`aspect-${arbitrary(compact)}`];
    }
    case "pointer-events":
      return one(lower === "none" || lower === "auto" ? `pointer-events-${lower}` : null);
    case "user-select":
      return one(["none", "text", "all", "auto"].includes(lower) ? `select-${lower}` : null);
    case "list-style-type":
      return one(["none", "disc", "decimal"].includes(lower) ? `list-${lower}` : null);
    default:
      return one(null);
  }
};

/**
 * A utility that stands for every value of `property`, to find the classes that set it: a property
 * taken away takes away every class that sets it.
 */
export const probesFor = (property: string): ReadonlyArray<string> => {
  const name = property.trim().toLowerCase();
  return [...probesOf(name), `[${name}:x]`];
};

/**
 * The value a utility sets `property` to, as `utilitiesFor` writes it back (`left-16` is `64px`,
 * `left-[59px]` `59px`, `absolute` itself); null for one that says it otherwise (`inset-0`).
 */
export const valueOfUtility = (
  property: string,
  utility: string,
  lengths: DesignLengths,
): string | null => {
  const free =
    /^\[[a-z-]+:(.+)\]$/u.exec(utility)?.[1] ?? /^-?[a-z][\w-]*?-\[(.+)\]$/u.exec(utility)?.[1];
  const step = /^(-?)[a-z][\w-]*?-(px|\d*\.?\d+)$/u.exec(utility);
  const value =
    free !== undefined
      ? free.replaceAll("_", " ")
      : step !== null
        ? `${step[1]!}${step[2] === "px" ? 1 : Number(step[2]) * lengths.step}px`
        : utility;
  const back = utilitiesFor(property, value, lengths);
  return back.length === 1 && back[0] === utility ? value : null;
};

/** A value of each property its utility takes, so the utility stands for all of them. */
const SAMPLES: Record<string, string> = {
  color: "#000001",
  "background-color": "#000001",
  "border-color": "#000001",
  "border-top-color": "#000001",
  "border-right-color": "#000001",
  "border-bottom-color": "#000001",
  "border-left-color": "#000001",
  fill: "#000001",
  stroke: "#000001",
  "outline-color": "#000001",
  "text-decoration-color": "#000001",
  "background-image": "none",
  "font-size": "13px",
  "font-weight": "550",
  "font-family": "x",
  "font-style": "italic",
  "line-height": "1.1",
  "letter-spacing": "0.3em",
  "text-align": "left",
  "text-transform": "uppercase",
  "text-decoration": "underline",
  "text-decoration-line": "underline",
  "white-space": "nowrap",
  opacity: "0.37",
  display: "block",
  position: "relative",
  visibility: "visible",
  "flex-direction": "row",
  "flex-wrap": "wrap",
  "align-items": "center",
  "justify-content": "center",
  "align-self": "center",
  "align-content": "center",
  flex: "none",
  "flex-grow": "2",
  "flex-shrink": "2",
  "grid-template-columns": "none",
  "grid-template-rows": "none",
  "grid-column": "1",
  "grid-row": "1",
  overflow: "hidden",
  "overflow-x": "hidden",
  "overflow-y": "hidden",
  "z-index": "7",
  "box-shadow": "none",
  filter: "none",
  "backdrop-filter": "none",
  "mix-blend-mode": "multiply",
  rotate: "7deg",
  cursor: "pointer",
  "object-fit": "cover",
  "aspect-ratio": "3/2",
  "pointer-events": "none",
  "user-select": "none",
  "list-style-type": "none",
  "border-style": "solid",
  "stroke-width": "2",
};

const FILTERS = [
  "blur-[3px]",
  "brightness-50",
  "contrast-50",
  "grayscale",
  "hue-rotate-15",
  "invert",
  "saturate-50",
  "sepia",
];

const probesOf = (name: string): ReadonlyArray<string> => {
  if (name === "filter") return ["filter-none", ...FILTERS, "drop-shadow-[0_0_red]"];
  if (name === "backdrop-filter") {
    return [
      "backdrop-filter-none",
      ...FILTERS.map((filter) => `backdrop-${filter}`),
      "backdrop-opacity-50",
    ];
  }
  if (name === "background") return ["bg-[#000001]", "bg-none"];
  if (name === "font-size") return ["text-[13px]", "text-xs"];
  if (name === "font-family") return ["font-[family-name:x]", "font-sans"];
  if (name.endsWith("radius")) return [...utilitiesFor(name, "3px"), ...utilitiesFor(name, "4px")];
  if (name.startsWith("border") && name.endsWith("-width")) {
    return utilitiesFor(name, "3px");
  }
  if (/^border(?:-(?:top|right|bottom|left|inline|block))?$/.test(name)) {
    return [
      ...utilitiesFor(`${name}-width`, "3px"),
      ...utilitiesFor(`${name}-color`, "#000001"),
      ...(name === "border" ? ["border-solid"] : []),
    ];
  }
  return utilitiesFor(name, SAMPLES[name] ?? "3px");
};
