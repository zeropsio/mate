/** The variables of `theme.css`: read with their value per theme, written back in place. */
import { textHash } from "./format.ts";
import type { DesignToken, NodeId, ScreenTree, TokenKind } from "./model.ts";
import { isColorValue } from "./utilities.ts";

/** A rule of the file whose declarations are variables: a theme's, or the base's (`@theme`, `:root`). */
interface Block {
  /** null: the base. */
  readonly theme: string | null;
  /** The bytes from the rule's line start to its closing brace, and its body inside the braces. */
  readonly start: number;
  readonly open: number;
  readonly close: number;
}

interface Declaration {
  readonly name: string;
  /** From the name to the end of its `;` (or of its value, when the last one has none). */
  readonly from: number;
  readonly to: number;
  readonly value: readonly [number, number];
}

const BASE = /^(?:@theme(?:\s+[\w\s()-]*)?|:root|html)$/;
/** One or more `[data-<axis>="value"]` in a row, after an optional `:root` or `html`. */
const THEMED = /^(?::root|html)?((?:\s*\[data-[\w-]+\s*=\s*(["']?)[\w-]+\2\s*\])+)$/;
const AXIS_PART = /\[data-([\w-]+)\s*=\s*(["']?)([\w-]+)\2\s*\]/g;

/**
 * A theme's key: `dark` for `[data-theme="dark"]` (one axis reads as it always did), `brand=kiln`
 * for another axis's value, and `dark+brand=kiln` for a block that sets where both meet. The
 * theme axis comes first, the others by name, so one block has one key however it is written.
 */
const keyOfSelector = (selector: string): string | null => {
  const run = THEMED.exec(selector)?.[1];
  if (run === undefined) return null;
  const parts = [...run.matchAll(AXIS_PART)].map(([, axis, , value]) =>
    axis === "theme" ? value! : `${axis!}=${value!}`,
  );
  if (
    new Set(parts.map((part) => (part.split("=").length === 1 ? "theme" : part.split("=")[0])))
      .size !== parts.length
  )
    return null;
  return parts.toSorted(byAxis).join("+");
};

const axisOfPart = (part: string) =>
  part.includes("=") ? part.slice(0, part.indexOf("=")) : "theme";
const byAxis = (a: string, b: string) => {
  const [one, other] = [axisOfPart(a), axisOfPart(b)];
  return one === other
    ? 0
    : one === "theme"
      ? -1
      : other === "theme"
        ? 1
        : one.localeCompare(other);
};

/**
 * The selector a key is written as: `dark+brand=kiln` → `[data-theme="dark"][data-brand="kiln"]`,
 * and, where two meet, also each inside the other, so a section of kiln on a dark page takes the
 * block of both as an element carrying both does.
 */
const selectorOfKey = (key: string) => {
  const parts = key
    .split("+")
    .map((part) =>
      part.includes("=")
        ? `[data-${axisOfPart(part)}="${part.slice(part.indexOf("=") + 1)}"]`
        : `[data-theme="${part}"]`,
    );
  if (parts.length !== 2) return parts.join("");
  const [one, other] = parts as [string, string];
  return `${one}${other},\n${one} ${other},\n${other} ${one}`;
};

/** A theme key's parts by axis: `dark+brand=kiln` → { theme: "dark", brand: "kiln" }. */
export const themeKeyParts = (key: string): Readonly<Record<string, string>> =>
  Object.fromEntries(
    key
      .split("+")
      .map((part) => [
        axisOfPart(part),
        part.includes("=") ? part.slice(part.indexOf("=") + 1) : part,
      ]),
  );

/** The key a choice of one value per axis is written under, or null when it chooses none. */
export const themeKeyOf = (chosen: Readonly<Record<string, string | null>>): string | null => {
  const parts = Object.entries(chosen)
    .filter((entry): entry is [string, string] => entry[1] !== null && entry[1] !== "")
    .map(([axis, value]) => (axis === "theme" ? value : `${axis}=${value}`))
    .toSorted(byAxis);
  return parts.length === 0 ? null : parts.join("+");
};

/**
 * What the base theme is called beside the other values of the `theme` axis: Light beside a dark
 * one, Dark beside a light one (the pair a person knows), else Base. Every place that names it
 * says this one word.
 */
export const baseThemeWords = (themes: ReadonlyArray<string>): string =>
  themes.includes("dark") && !themes.includes("light")
    ? "Light"
    : themes.includes("light") && !themes.includes("dark")
      ? "Dark"
      : "Base";

/**
 * The axes a theme file's keys name, `theme` (light and dark) first, each with its values in the
 * file's order. Keys where two axes meet name no axis of their own.
 */
export const themeAxes = (
  keys: ReadonlyArray<string>,
): ReadonlyArray<{ readonly axis: string; readonly values: ReadonlyArray<string> }> => {
  const axes = new Map<string, string[]>();
  for (const key of keys) {
    if (key.includes("+")) continue;
    const axis = axisOfPart(key);
    const value = themeKeyParts(key)[axis]!;
    const values = axes.get(axis) ?? [];
    if (!values.includes(value)) values.push(value);
    axes.set(axis, values);
  }
  return [...axes]
    .map(([axis, values]) => ({ axis, values }))
    .toSorted((a, b) =>
      byAxis(a.axis === "theme" ? "x" : `${a.axis}=x`, b.axis === "theme" ? "x" : `${b.axis}=x`),
    );
};

/**
 * A variable's value under a choice of one value per axis, as the browser's cascade gives it: the
 * block that names the most of the chosen values wins (a meeting of two beats either), a later
 * block beats an earlier one that names as many, and the base stands under all of them.
 */
export const themedValue = (
  token: DesignToken,
  chosen: Readonly<Record<string, string | null>>,
): string => {
  const key = themedKey(token, chosen);
  return key === null ? token.value : token.themes[key]!;
};

/**
 * What an element is drawn in, one value per axis (`theme`, `brand`…): the nearest element around
 * it, itself and the page's body included, that sets the axis (`data-theme="dark"`), else what the
 * canvas shows (`shown`, its own null for the base). Every list that draws a variable beside the
 * element draws it in this (`themedValue`): a dark island in a light page is dark.
 */
export const chosenAround = (
  tree: ScreenTree,
  node: NodeId,
  shown: Readonly<Record<string, string | null>>,
  axes: ReadonlyArray<string>,
): Readonly<Record<string, string | null>> => {
  const chosen: Record<string, string | null> = { ...shown };
  const open = new Set(axes);
  for (let at = tree.nodes.get(node); at !== undefined && open.size > 0;) {
    for (const axis of open) {
      const own = at.attributes.get(`data-${axis}`);
      if (own === undefined) continue;
      chosen[axis] = own;
      open.delete(axis);
    }
    at = at.parent === null ? undefined : tree.nodes.get(at.parent);
  }
  return chosen;
};

/**
 * The theme a variable's value comes from under a choice (`themedValue`'s winner), as its key
 * (`dark`); null: the base. A change of the value shown is a change of that theme's.
 */
export const themedKey = (
  token: DesignToken,
  chosen: Readonly<Record<string, string | null>>,
): string | null => {
  let best: { readonly key: string; readonly parts: number } | null = null;
  for (const key of Object.keys(token.themes)) {
    const parts = themeKeyParts(key);
    const fits = Object.entries(parts).every(([axis, wanted]) => chosen[axis] === wanted);
    const count = Object.keys(parts).length;
    if (fits && (best === null || count >= best.parts)) best = { key, parts: count };
  }
  return best?.key ?? null;
};

/** The rules at the file's top level, comments and strings skipped. */
const blocks = (text: string): Block[] => {
  const out: Block[] = [];
  let depth = 0;
  let statement = 0;
  let open = -1;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === "/" && text[index + 1] === "*") {
      const end = text.indexOf("*/", index + 2);
      index = end < 0 ? text.length : end + 1;
      continue;
    }
    if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < text.length && text[end] !== char) end += text[end] === "\\" ? 2 : 1;
      index = end;
      continue;
    }
    if (char === "{") {
      if (depth === 0) open = index;
      depth++;
    } else if (char === "}") {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && open >= 0) {
        const prelude = stripComments(text.slice(statement, open)).trim().replace(/\s+/g, " ");
        const themed = prelude.split(",").map((selector) => keyOfSelector(selector.trim()));
        const theme = BASE.test(prelude)
          ? null
          : themed.length > 0 && themed.every((name) => name !== null && name === themed[0])
            ? themed[0]!
            : undefined;
        if (theme !== undefined) {
          out.push({
            theme,
            start:
              statement +
              (text.slice(statement, open).length - text.slice(statement, open).trimStart().length),
            open,
            close: index,
          });
        }
        open = -1;
        statement = index + 1;
      }
    } else if (char === ";" && depth === 0) {
      statement = index + 1;
    }
  }
  return out;
};

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

/** The variables a rule declares, in order; `--color-*: initial` resets a namespace and is no variable. */
const declarations = (text: string, block: Block): Declaration[] => {
  const out: Declaration[] = [];
  const body = text.slice(block.open + 1, block.close);
  const pattern = /(--[\w-]+(?:-\*)?)\s*:/g;
  let depth = 0;
  let index = 0;
  while (index < body.length) {
    const char = body[index]!;
    if (char === "/" && body[index + 1] === "*") {
      const end = body.indexOf("*/", index + 2);
      index = end < 0 ? body.length : end + 2;
      continue;
    }
    if (char === "{") depth++;
    if (char === "}") depth--;
    if (
      depth === 0 &&
      char === "-" &&
      body[index + 1] === "-" &&
      (index === 0 || /[\s;{]/.test(body[index - 1]!))
    ) {
      pattern.lastIndex = index;
      const match = pattern.exec(body);
      if (match && match.index === index) {
        const valueFrom = index + match[0].length;
        let end = valueFrom;
        let nested = 0;
        while (end < body.length && !(nested === 0 && body[end] === ";")) {
          if (body[end] === "(") nested++;
          if (body[end] === ")") nested--;
          end++;
        }
        const raw = body.slice(valueFrom, end);
        const lead = raw.length - raw.trimStart().length;
        const value: [number, number] = [valueFrom + lead, valueFrom + raw.trimEnd().length];
        const offset = block.open + 1;
        if (!match[1]!.endsWith("*")) {
          out.push({
            name: match[1]!,
            from: offset + index,
            to: offset + Math.min(body.length, end + 1),
            value: [offset + value[0], offset + value[1]],
          });
        }
        index = end + 1;
        continue;
      }
    }
    index++;
  }
  return out;
};

const kindOf = (name: string, value: string): TokenKind => {
  // A text style's values beside its size (`textStyles.ts`) are each of its own kind.
  const styled =
    /^--text-[\w-]+?--(font-family|font-weight|line-height|letter-spacing|text-transform)$/.exec(
      name,
    )?.[1];
  if (styled !== undefined) {
    return styled === "font-family"
      ? "font"
      : styled === "letter-spacing"
        ? "length"
        : styled === "text-transform"
          ? "other"
          : "number";
  }
  // A setting that rides on another (`--font-display--font-variation-settings`) is not of its
  // namespace's kind: it is no font, and stands among the other values.
  if (name.includes("--", 2)) return "other";
  if (name.startsWith("--color-")) return "color";
  // A shadow's layers are listed with commas, as a font's families are: its name says which it is.
  if (/^--(?:shadow|inset-shadow|drop-shadow|text-shadow)(?:-|$)/.test(name)) return "other";
  if (name.startsWith("--font-weight-")) return "number";
  if (name.startsWith("--font-")) return "font";
  if (/^--(?:spacing|radius|text|container|breakpoint|tracking|blur)(?:-|$)/.test(name)) {
    return "length";
  }
  const trimmed = value.trim();
  if (isColorValue(trimmed)) return "color";
  if (
    /^-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|%|vh|vw|vmin|vmax|ch|ex|pt)$/.test(trimmed) ||
    trimmed.startsWith("calc(")
  )
    return "length";
  // A switch: a name that asks a yes or no (`--show-badge`), written 1 or 0.
  if (/^--(?:is|has|show|use|with)-/.test(name) && /^[01]$/.test(trimmed)) return "switch";
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) return "number";
  if (/^(["']).*\1$/s.test(trimmed)) return "word";
  if (/,|^(?:serif|sans-serif|monospace|system-ui|ui-[a-z-]+)$/.test(trimmed)) return "font";
  return "other";
};

export const readTokens = (
  theme: string,
): {
  readonly tokens: ReadonlyArray<DesignToken>;
  /** `dark` for `[data-theme="dark"]`, in the file's order. The unnamed base is not listed. */
  readonly themes: ReadonlyArray<string>;
} => {
  const found = new Map<string, { base: string | null; themes: Record<string, string> }>();
  const themes: string[] = [];
  for (const block of blocks(theme)) {
    if (block.theme !== null && !themes.includes(block.theme)) themes.push(block.theme);
    for (const declaration of declarations(theme, block)) {
      const value = theme.slice(...declaration.value);
      const entry = found.get(declaration.name) ?? { base: null, themes: {} };
      if (block.theme === null) entry.base = value;
      else entry.themes[block.theme] = value;
      found.set(declaration.name, entry);
    }
  }
  const kinds = new Map(
    [...found].map(([name, entry]) => [
      name,
      kindOf(name, entry.base ?? Object.values(entry.themes)[0] ?? ""),
    ]),
  );
  // A variable that points at another is of that one's kind: `--color-action: var(--color-brand)`.
  const kindFollowing = (name: string, seen: Set<string>): TokenKind => {
    const entry = found.get(name);
    const target = aliasOf(entry?.base ?? Object.values(entry?.themes ?? {})[0] ?? "");
    if (target === null || seen.has(target) || !found.has(target))
      return kinds.get(name) ?? "other";
    return kindFollowing(target, new Set(seen).add(name));
  };
  return {
    tokens: [...found].map(([name, entry]) => ({
      name,
      kind: kindFollowing(name, new Set()),
      value: entry.base ?? "",
      themes: entry.themes,
    })),
    themes,
  };
};

/** The variable a value points at, `var(--color-brand)` → `--color-brand`; null for any other value. */
export const aliasOf = (value: string): string | null =>
  /^var\(\s*(--[\w-]+)\s*\)$/.exec(value.trim())?.[1] ?? null;

const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const indentOf = (text: string, at: number) => /^[ \t]*/.exec(text.slice(lineStart(text, at)))![0];

const newBlock = (text: string, theme: string | null, body: string) => {
  const selector = theme === null ? "@theme" : selectorOfKey(theme);
  const separator =
    text === "" ? "" : text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
  return `${text}${separator}${selector} {\n${body}}\n`;
};

/** `theme` null sets the base value; `value` null removes the variable there. */
export const setToken = (
  text: string,
  change: { readonly name: string; readonly theme: string | null; readonly value: string | null },
): string => {
  const block = blocks(text).find((candidate) => candidate.theme === change.theme);
  if (!block) {
    return change.value === null
      ? text
      : newBlock(text, change.theme, `  ${change.name}: ${change.value};\n`);
  }
  const own = declarations(text, block);
  const existing = own.findLast((declaration) => declaration.name === change.name);
  if (existing && change.value !== null) {
    return text.slice(0, existing.value[0]) + change.value + text.slice(existing.value[1]);
  }
  if (existing) {
    const start = lineStart(text, existing.from);
    const after = text.indexOf("\n", existing.to);
    // A comment after it on its line goes with it.
    const rest = text
      .slice(existing.to, after < 0 ? text.length : after)
      .replace(/\/\*[\s\S]*?\*\//g, "");
    const ownLine = /^[ \t]*$/.test(text.slice(start, existing.from)) && /^[ \t]*$/.test(rest);
    if (ownLine) return text.slice(0, start) + text.slice(after < 0 ? text.length : after + 1);
    let from = existing.from;
    while (from > block.open + 1 && /[ \t]/.test(text[from - 1]!)) from--;
    return text.slice(0, from) + text.slice(existing.to);
  }
  if (change.value === null) return text;
  const declaration = `${change.name}: ${change.value};`;
  const last = own.at(-1);
  if (last) {
    const indent = indentOf(text, last.from);
    const onOwnLine = /^[ \t]*$/.test(text.slice(lineStart(text, last.from), last.from));
    return onOwnLine
      ? `${text.slice(0, last.to)}\n${indent}${declaration}${text.slice(last.to)}`
      : `${text.slice(0, last.to)} ${declaration}${text.slice(last.to)}`;
  }
  const inner = text.slice(block.open + 1, block.close);
  const blockIndent = indentOf(text, block.start);
  if (inner.trim() === "") {
    return `${text.slice(0, block.open + 1)}\n${blockIndent}  ${declaration}\n${blockIndent}${text.slice(block.close)}`;
  }
  return `${text.slice(0, block.open + 1)}\n${blockIndent}  ${declaration}${text.slice(block.open + 1)}`;
};

export const addTheme = (text: string, theme: string): string =>
  blocks(text).some((block) => block.theme === theme) ? text : newBlock(text, theme, "");

export const removeTheme = (text: string, theme: string): string => {
  let out = text;
  for (const block of blocks(text)
    .filter((candidate) => candidate.theme === theme)
    .toSorted((a, b) => b.start - a.start)) {
    let from = lineStart(out, block.start);
    let to = out.indexOf("\n", block.close);
    to = to < 0 ? out.length : to + 1;
    // The blank line that set it apart goes with it.
    if (from >= 2 && out.slice(from - 2, from) === "\n\n") from--;
    else if (to < out.length && out[to] === "\n" && from === 0) to++;
    out = out.slice(0, from) + out.slice(to);
  }
  return out;
};

/** The Tailwind utilities that name a variable of each namespace by its key: `--color-brand` → `bg-brand`. */
const SIDES = ["", "x", "y", "t", "r", "b", "l", "s", "e"];
const UTILITIES: Readonly<Record<string, ReadonlyArray<string>>> = {
  color: [
    "bg",
    "text",
    ...SIDES.map((side) => (side === "" ? "border" : `border-${side}`)),
    "outline",
    "ring",
    "ring-offset",
    "fill",
    "stroke",
    "from",
    "via",
    "to",
    "decoration",
    "accent",
    "caret",
    "divide",
    "placeholder",
    "shadow",
    "inset-shadow",
    "inset-ring",
    "drop-shadow",
  ],
  radius: [
    "rounded",
    ...["t", "r", "b", "l", "s", "e", "tl", "tr", "br", "bl", "ss", "se", "es", "ee"].map(
      (side) => `rounded-${side}`,
    ),
  ],
  font: ["font"],
  "font-weight": ["font"],
  text: ["text"],
  spacing: [
    ...["p", "m"].flatMap((box) => SIDES.map((side) => `${box}${side}`)),
    "gap",
    "gap-x",
    "gap-y",
    "space-x",
    "space-y",
    "w",
    "h",
    "size",
    "min-w",
    "min-h",
    "max-w",
    "max-h",
    "inset",
    "inset-x",
    "inset-y",
    "top",
    "right",
    "bottom",
    "left",
    "start",
    "end",
    "translate-x",
    "translate-y",
    "basis",
  ],
  shadow: ["shadow"],
  blur: ["blur"],
  tracking: ["tracking"],
  leading: ["leading"],
};

/** A variable's namespace and key as Tailwind reads them: `--color-brand-ink` → color, brand-ink. */
const tailwindName = (
  name: string,
): { readonly utilities: ReadonlyArray<string>; readonly key: string } | null => {
  const bare = name.replace(/^--/, "");
  const namespace = Object.keys(UTILITIES)
    .filter((each) => bare.startsWith(`${each}-`))
    .toSorted((a, b) => b.length - a.length)[0];
  if (namespace === undefined) return null;
  return { utilities: UTILITIES[namespace]!, key: bare.slice(namespace.length + 1) };
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Each class of each `class="…"` of an HTML text, changed by `change` (null leaves it). */
const mapClasses = (text: string, change: (utility: string) => string | null): string =>
  text.replace(
    /(\sclass\s*=\s*)(["'])([^"']*)\2/giu,
    (whole, head: string, quote: string, list: string) => {
      const next = list.replace(/[^\s]+/gu, (token) => {
        const at = token.lastIndexOf(":");
        const variants = token.slice(0, at + 1);
        const changed = change(token.slice(at + 1));
        return changed === null ? token : `${variants}${changed}`;
      });
      return next === list ? whole : `${head}${quote}${next}${quote}`;
    },
  );

/** A class naming the variable by its key, split where the key stands: `hover:` aside, `!bg-brand/50`. */
const classMatcher = (name: string) => {
  const tailwind = tailwindName(name);
  if (tailwind === null) return null;
  const pattern = new RegExp(
    `^(!?-?(?:${tailwind.utilities.map(escapeRegExp).join("|")})-)${escapeRegExp(tailwind.key)}((?:/[^\\s!]+)?!?)$`,
  );
  return (utility: string) => pattern.exec(utility);
};

const varPattern = (name: string) => new RegExp(`var\\(\\s*${escapeRegExp(name)}(?=\\s*[,)])`, "g");
const declarationPattern = (name: string) =>
  new RegExp(`(^|[\\s;{])${escapeRegExp(name)}(?=\\s*:)`, "gm");

/**
 * A file with a variable renamed: its declarations (in `theme.css`), every `var(--x)`, and every
 * Tailwind class that names it by its key, when both names are of one namespace (`bg-brand` →
 * `bg-primary`).
 */
export const renameToken = (text: string, from: string, to: string): string => {
  if (from === to) return text;
  let out = text
    .replace(declarationPattern(from), `$1${to}`)
    .replace(varPattern(from), `var(${to}`);
  const match = classMatcher(from);
  const target = tailwindName(to);
  const source = tailwindName(from);
  if (
    match !== null &&
    target !== null &&
    source !== null &&
    target.utilities === source.utilities
  ) {
    out = mapClasses(out, (utility) => {
      const found = match(utility);
      return found === null ? null : `${found[1]}${target.key}${found[2]}`;
    });
  }
  return out;
};

/** How many times a file uses a variable: its `var(--x)`s and the classes that name it. */
export const tokenUses = (text: string, name: string): number => {
  let count = text.match(varPattern(name))?.length ?? 0;
  const match = classMatcher(name);
  if (match !== null) {
    mapClasses(text, (utility) => {
      if (match(utility) !== null) count++;
      return null;
    });
  }
  return count;
};

/**
 * A file with a variable's uses written as its value, before the variable goes: `var(--x)` → its
 * value, `bg-brand` → `bg-[#2f6f4f]`. Its declarations are `setToken`'s to remove.
 */
export const inlineToken = (text: string, name: string, value: string): string => {
  const uses = new RegExp(`var\\(\\s*${escapeRegExp(name)}\\s*(?:,[^)]*)?\\)`, "g");
  const arbitrary = value.trim().replace(/\s+/g, "_");
  // Inside a class (`bg-[linear-gradient(90deg,var(--color-brand),…)]`) a space ends the class:
  // the value goes in as Tailwind writes one, spaces as `_`.
  let out = mapClasses(text, (utility) => {
    const written = utility.replace(uses, arbitrary);
    return written === utility ? null : written;
  }).replace(uses, value);
  const match = classMatcher(name);
  if (match !== null) {
    out = mapClasses(out, (utility) => {
      const found = match(utility);
      return found === null ? null : `${found[1]}[${arbitrary}]${found[2]}`;
    });
  }
  return out;
};

/**
 * An app's own stylesheet read as a theme: its `@theme`, `:root` and `[data-theme]` blocks as the
 * design's are, and a theme by class (`.dark { … }`, as shadcn writes it) as `[data-theme="dark"]`.
 */
export const readAppTokens = (css: string): ReturnType<typeof readTokens> => {
  const read = readTokens(
    unlayered(css).replace(/(^|\})(\s*)\.([\w-]+)(\s*\{)/g, '$1$2[data-theme="$3"]$4'),
  );
  return { ...read, tokens: read.tokens.map(withTripleColours) };
};

/** The rules inside `@layer … { }` as if they stood at the top: shadcn states its theme there. */
const unlayered = (css: string): string => {
  let out = css;
  for (;;) {
    const match = /@layer\s+[\w-]+\s*\{/u.exec(out);
    if (match === null) return out;
    let depth = 1;
    let at = match.index + match[0].length;
    while (at < out.length && depth > 0) {
      if (out[at] === "{") depth++;
      else if (out[at] === "}") depth--;
      at++;
    }
    out = `${out.slice(0, match.index)}${out.slice(match.index + match[0].length, at - 1)}${out.slice(at)}`;
  }
};

/**
 * A colour as shadcn's older themes write it: the three numbers of `hsl()` alone (`222.2 84% 4.9%`,
 * maybe `/ 0.5`), which the app wraps where it uses it (`hsl(var(--background))`).
 */
export const HSL_TRIPLE =
  /^-?\d*\.?\d+(?:deg)?\s+\d*\.?\d+%\s+\d*\.?\d+%(?:\s*\/\s*\d*\.?\d+%?)?$/u;

/**
 * An app's variable whose values are such numbers, as the colour they make (`hsl(222.2 84% 4.9%)`):
 * in the design it is a colour like any other, and alike to the app's where both say one colour.
 */
const withTripleColours = (token: DesignToken): DesignToken => {
  const values = [token.value, ...Object.values(token.themes)].filter((value) => value !== "");
  if (values.length === 0 || !values.every((value) => HSL_TRIPLE.test(value.trim()))) return token;
  const wrap = (value: string) => (value === "" ? value : `hsl(${value.trim()})`);
  return {
    ...token,
    kind: "color",
    value: wrap(token.value),
    themes: Object.fromEntries(
      Object.entries(token.themes).map(([key, value]) => [key, wrap(value)]),
    ),
  };
};

/**
 * Which side moved a value since the design and the app last held it alike: `here` the design,
 * `app` the app, `both` each its own way, `unseen` never seen alike, so nobody can tell.
 */
export type ThemeSide = "here" | "app" | "both" | "unseen";

/** A variable whose value the app and the design state differently in one theme (null: the base). */
export interface ThemeDifference {
  readonly name: string;
  readonly theme: string | null;
  /** null: the design does not have it there. */
  readonly design: string | null;
  readonly app: string;
  readonly side: ThemeSide;
}

/** One variable in one theme, as `appThemeAt` keys it: `--color-brand`, `--color-brand dark`. */
const placeOf = (name: string, theme: string | null) =>
  theme === null ? name : `${name} ${theme}`;
const valueHash = (value: string | null) => textHash(value?.trim() ?? "");

/** Every variable the app's stylesheet states, in each theme, beside the design's value there. */
const appPlaces = (design: string, app: string) => {
  const mine = new Map(readTokens(design).tokens.map((token) => [token.name, token]));
  return readAppTokens(app).tokens.flatMap((token) => {
    const own = mine.get(token.name);
    const places: Array<[string | null, string]> = [
      ...(token.value === "" ? [] : [[null, token.value] as [null, string]]),
      ...Object.entries(token.themes),
    ];
    return places.map(([theme, value]) => ({
      name: token.name,
      theme,
      design:
        own === undefined ? null : theme === null ? own.value || null : (own.themes[theme] ?? null),
      app: value,
    }));
  });
};

/**
 * What the app's stylesheet says that the design's theme does not, or says otherwise, and which side
 * moved it: `agreed` holds each place's value as both last held it (`themeAgreed`).
 */
export const themeDifferences = (
  design: string,
  app: string,
  agreed: Readonly<Record<string, string>> = {},
): ReadonlyArray<ThemeDifference> =>
  appPlaces(design, app).flatMap((place) => {
    if (place.design?.trim() === place.app.trim()) return [];
    const was = agreed[placeOf(place.name, place.theme)];
    const side: ThemeSide =
      was === undefined
        ? "unseen"
        : valueHash(place.design) === was
          ? "app"
          : valueHash(place.app) === was
            ? "here"
            : "both";
    return [{ ...place, side }];
  });

/**
 * Each place's value where the design and the app hold it alike now, else as they last did
 * (`before`): the canvas's record, kept in `design.json`'s `appThemeAt`. Places the app no longer
 * states are forgotten.
 */
export const themeAgreed = (
  design: string,
  app: string,
  before: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    appPlaces(design, app)
      .flatMap((place): Array<readonly [string, string]> => {
        const key = placeOf(place.name, place.theme);
        const was = before[key];
        if (place.design?.trim() === place.app.trim()) return [[key, valueHash(place.app)]];
        return was === undefined ? [] : [[key, was]];
      })
      .toSorted(([a], [b]) => a.localeCompare(b)),
  );

/** One side for several differences, as a variable's row or the page says it. */
export const sideOf = (differences: ReadonlyArray<ThemeDifference>): ThemeSide | null => {
  if (differences.length === 0) return null;
  if (differences.some((difference) => difference.side === "unseen")) return "unseen";
  const sides = new Set(differences.map((difference) => difference.side));
  return sides.size === 1 ? differences[0]!.side : "both";
};

/**
 * The app's theme against the design's, as a page says it: one side for all, the values the app
 * changed (or that were never held alike) to bring in, and those changed here to build into the app.
 */
export const themeStanding = (differences: ReadonlyArray<ThemeDifference>) => {
  const toBuild = differences.filter((each) => each.side === "here" || each.side === "both");
  const toBring = differences.filter((each) => each.side !== "here");
  const variables = (some: ReadonlyArray<ThemeDifference>) =>
    new Set(some.map((each) => each.name)).size;
  return {
    side: sideOf(differences),
    toBring,
    toBuild,
    /** How many variables each press takes along. */
    bringCount: variables(toBring),
    buildCount: variables(toBuild),
  };
};

/** The design's theme with the given differences written where they stand, the app's value each. */
export const writeDifferences = (
  design: string,
  differences: ReadonlyArray<ThemeDifference>,
): string => {
  let out = design;
  for (const difference of differences) {
    if (difference.theme !== null) out = addTheme(out, difference.theme);
    out = setToken(out, { name: difference.name, theme: difference.theme, value: difference.app });
  }
  return out;
};

/** The design's theme with every one of the app's values brought in. */
export const bringInTheme = (design: string, app: string): string =>
  writeDifferences(design, themeDifferences(design, app));

/** The files of an app as likely as any to hold its theme: its variables' file, else its Tailwind entry. */
export const themeCandidates = (paths: ReadonlyArray<string>): ReadonlyArray<string> => {
  const score = (path: string) => {
    const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
    if (/node_modules|\/dist\/|\/build\/|\.min\./.test(path)) return 0;
    if (/^(?:theme|tokens|variables)\.css$/.test(name)) return 5;
    if (/^(?:globals|app|index|main|styles|tailwind)\.css$/.test(name)) return 4;
    if (/^tailwind\.config\.(?:js|ts|mjs|cjs)$/.test(name)) return 2;
    if (name.endsWith(".css")) return 1;
    return 0;
  };
  // Only the likeliest kind is offered: a picker shows where several are as likely, never a reset.
  const best = Math.max(0, ...paths.map(score));
  return paths
    .filter((path) => best > 0 && score(path) === best)
    .toSorted((a, b) => a.length - b.length || a.localeCompare(b));
};

/** An app's Tailwind config (`tailwind.config.js`, `.ts`, `.mjs`, `.cjs`) by its path. */
export const isTailwindConfig = (path: string): boolean =>
  /(?:^|\/)tailwind\.config\.(?:js|ts|mjs|cjs)$/u.test(path);

/**
 * The colours a Tailwind config states (`theme.colors`, `theme.extend.colors`), as the theme's
 * variables Tailwind 4 names them (`brand.DEFAULT` → `--color-brand`, `brand.dark` →
 * `--color-brand-dark`), in one `@theme` block: read from its text, never run. Only what is
 * written out counts (a quoted colour in an object of quoted keys and words); a value worked out
 * by code (an import, a call, a spread, `hsl(var(--x))` that the stylesheet states) is not.
 */
export const tailwindConfigTheme = (source: string): string => {
  // Its comments out, its strings as they are (`"./src/**/*.tsx"` holds no comment).
  let text = "";
  for (let at = 0; at < source.length;) {
    const character = source[at]!;
    if (character === '"' || character === "'" || character === "`") {
      let end = at + 1;
      while (end < source.length && source[end] !== character) end += source[end] === "\\" ? 2 : 1;
      text += source.slice(at, end + 1);
      at = end + 1;
    } else if (source.startsWith("//", at)) {
      const end = source.indexOf("\n", at);
      at = end === -1 ? source.length : end;
    } else if (source.startsWith("/*", at)) {
      const end = source.indexOf("*/", at + 2);
      at = end === -1 ? source.length : end + 2;
    } else {
      text += character;
      at += 1;
    }
  }
  const found = new Map<string, string>();
  /** The object literal that starts at `at` (its `{`): each key's string or inner object. */
  const read = (at: number, prefix: string): number => {
    let index = at + 1;
    const skipSpace = () => {
      while (index < text.length && /[\s,]/u.test(text[index]!)) index += 1;
    };
    const stringAt = (): string | null => {
      const quote = text[index];
      if (quote !== '"' && quote !== "'" && quote !== "`") return null;
      let end = index + 1;
      while (end < text.length && text[end] !== quote) end += text[end] === "\\" ? 2 : 1;
      const value = text.slice(index + 1, end);
      index = end + 1;
      return quote === "`" && value.includes("${") ? null : value;
    };
    /** Past one value of any kind: to the `,` or `}` that ends it at this depth. */
    const skipValue = () => {
      let depth = 0;
      while (index < text.length) {
        const character = text[index]!;
        if (character === '"' || character === "'" || character === "`") {
          stringAt();
          continue;
        }
        if ("{[(".includes(character)) depth += 1;
        else if ("}])".includes(character)) {
          if (depth === 0) return;
          depth -= 1;
        } else if (character === "," && depth === 0) return;
        index += 1;
      }
    };
    for (;;) {
      skipSpace();
      if (index >= text.length || text[index] === "}") return index + 1;
      if (text.startsWith("...", index)) {
        skipValue();
        continue;
      }
      const quoted = stringAt();
      const key = quoted ?? /^[\w$-]+/u.exec(text.slice(index))?.[0] ?? null;
      if (quoted === null) index += key?.length ?? 1;
      skipSpace();
      if (key === null || text[index] !== ":") {
        skipValue();
        continue;
      }
      index += 1;
      skipSpace();
      const name = key === "DEFAULT" ? prefix : prefix === "" ? key : `${prefix}-${key}`;
      if (text[index] === "{") index = read(index, name);
      else {
        const value = stringAt();
        if (value !== null && name !== "" && !/var\(/u.test(value)) found.set(name, value.trim());
        skipValue();
      }
    }
  };
  for (const match of text.matchAll(/\bcolors\s*:\s*\{/gu))
    read(match.index + match[0].length - 1, "");
  if (found.size === 0) return "";
  const lines = [...found].map(([name, value]) => `  --color-${name}: ${value};`);
  return `@theme {\n${lines.join("\n")}\n}\n`;
};
