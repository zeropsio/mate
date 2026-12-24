/**
 * A design's saved text styles, as Tailwind 4 writes them in `theme.css`: every value a variable of
 * the theme, the size Tailwind's own `--text-<name>` with its `--line-height`, `--letter-spacing`
 * and `--font-weight` (what Tailwind's `text-<name>` sets), the face and case beside them in the
 * same form (`--font-family`, `--text-transform`), set by an `@utility text-<name>` of the same name
 * because Tailwind's utility does not carry them. A page uses one class, `text-title`; a class
 * beside it that sets one of the six (`leading-6`, `font-bold`) wins over the style, and is where
 * the text departs from it.
 */
import { editClasses } from "./edit.ts";
import { inlineToken, readTokens, renameToken, setToken, tokenUses } from "./tokens.ts";
import { isTextStyleName, probesFor, splitVariants, tailwindClasses } from "./utilities.ts";

export { isTextStyleName };

/** What a text style holds, in the order the inspector shows them. */
export const TEXT_STYLE_PROPERTIES = [
  "font-family",
  "font-weight",
  "font-size",
  "line-height",
  "letter-spacing",
  "text-transform",
] as const;
export type TextStyleProperty = (typeof TEXT_STYLE_PROPERTIES)[number];

/** One text style: each value as CSS writes it; null where the style leaves it to the page. */
export interface TextStyle {
  /** As its class names it: `title` for `text-title`. */
  readonly name: string;
  readonly values: Readonly<Record<TextStyleProperty, string | null>>;
}

/** The theme's variable of each value beside the size: `--text-title--line-height`. */
const NESTED: ReadonlyArray<readonly [TextStyleProperty, string]> = [
  ["line-height", "--line-height"],
  ["letter-spacing", "--letter-spacing"],
  ["font-weight", "--font-weight"],
  ["font-family", "--font-family"],
  ["text-transform", "--text-transform"],
];
/** What the style's own `@utility` sets: Tailwind's `text-<name>` sets the rest. */
const OWN: ReadonlyArray<TextStyleProperty> = ["font-family", "text-transform"];

/** The variable that holds one value of a style: `--text-title--line-height`. */
export const textStyleVariable = (name: string, property: TextStyleProperty): string =>
  property === "font-size"
    ? `--text-${name}`
    : `--text-${name}${NESTED.find(([each]) => each === property)![1]}`;

const STYLE_VARIABLE = /^--text-([a-z0-9][\w-]*)$/u;

export const textStyleClass = (name: string): string => `text-${name}`;

/** A style's name as a person reads it: `body-small` → Body small. */
export const textStyleWords = (name: string): string => {
  const words = name.replace(/[-_]+/gu, " ").trim();
  return words === "" ? name : `${words[0]!.toUpperCase()}${words.slice(1)}`;
};

/** A typed name as a class names it: `Body small` → `body-small`; null when nothing is left. */
export const textStyleName = (typed: string): string | null => {
  const slug = typed
    .trim()
    .toLowerCase()
    .replace(/^text-/u, "")
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return slug === "" || /^\d/u.test(slug) ? null : slug;
};

/** The top-level `@utility text-<name> { … }` of the theme: its span and its body. */
const utilityOf = (theme: string, name: string) => {
  const head = new RegExp(`(^|\\n)[ \\t]*@utility\\s+text-${escape(name)}\\s*\\{`, "u").exec(theme);
  if (head === null) return null;
  const open = head.index + head[0].length - 1;
  let depth = 0;
  for (let at = open; at < theme.length; at++) {
    if (theme[at] === "{") depth++;
    else if (theme[at] === "}" && --depth === 0) {
      return {
        start: head.index + head[1]!.length,
        end: at + 1,
        body: theme.slice(open + 1, at),
      };
    }
  }
  return null;
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const declared = (body: string, property: string) =>
  new RegExp(`(?:^|[;{\\s])${property}\\s*:\\s*([^;]+)`, "u").exec(body)?.[1]?.trim() ?? null;

/** The design's text styles, in the order the theme declares them. */
export const readTextStyles = (theme: string): ReadonlyArray<TextStyle> => {
  const { tokens } = readTokens(theme);
  const base = new Map(tokens.map((token) => [token.name, token.value]));
  return tokens.flatMap((token): TextStyle[] => {
    const name = STYLE_VARIABLE.exec(token.name)?.[1];
    if (name === undefined || !isTextStyleName(name) || token.value === "") return [];
    const utility = utilityOf(theme, name);
    const values: Record<TextStyleProperty, string | null> = Object.fromEntries(
      TEXT_STYLE_PROPERTIES.map((property) => [property, null]),
    ) as Record<TextStyleProperty, string | null>;
    values["font-size"] = token.value;
    for (const [property, suffix] of NESTED)
      values[property] = base.get(`${token.name}${suffix}`) || null;
    // A utility written by hand with its values in it (`font-family: var(--font-display)`).
    for (const property of OWN) {
      const written = utility === null ? null : declared(utility.body, property);
      if (written !== null && !written.startsWith(`var(--text-${name}--`))
        values[property] ??= written;
    }
    return [{ name, values }];
  });
};

/** The theme with the style written as it is: every value in its place, none left that it lacks. */
export const writeTextStyle = (theme: string, style: TextStyle): string => {
  const variable = `--text-${style.name}`;
  let out = setToken(theme, { name: variable, theme: null, value: style.values["font-size"] });
  for (const [property, suffix] of NESTED)
    out = setToken(out, {
      name: `${variable}${suffix}`,
      theme: null,
      value: style.values[property],
    });
  const lines = OWN.flatMap((property) =>
    style.values[property] === null
      ? []
      : [`  ${property}: var(${textStyleVariable(style.name, property)});`],
  );
  const block = lines.length === 0 ? "" : `@utility text-${style.name} {\n${lines.join("\n")}\n}`;
  const standing = utilityOf(out, style.name);
  if (standing !== null) {
    if (block !== "") return `${out.slice(0, standing.start)}${block}${out.slice(standing.end)}`;
    const after = out.slice(standing.end).replace(/^[ \t]*\n/u, "");
    return `${out.slice(0, standing.start).replace(/\n[ \t]*\n$/u, "\n")}${after}`;
  }
  if (block === "") return out;
  return `${out}${out === "" || out.endsWith("\n\n") ? "" : out.endsWith("\n") ? "\n" : "\n\n"}${block}\n`;
};

/** The theme without the style: its variables and its utility go. */
export const removeTextStyle = (theme: string, name: string): string => {
  const empty = Object.fromEntries(TEXT_STYLE_PROPERTIES.map((property) => [property, null]));
  return writeTextStyle(theme, { name, values: empty as TextStyle["values"] });
};

/**
 * A text with the style named anew: its variables and utility in the theme, and on a page every
 * class that uses it (`md:text-title` too), by the one rename of a variable.
 */
export const renameTextStyleIn = (text: string, from: string, to: string): string => {
  let out = renameToken(text, `--text-${from}`, `--text-${to}`);
  for (const [, suffix] of NESTED)
    out = renameToken(out, `--text-${from}${suffix}`, `--text-${to}${suffix}`);
  return out.replace(
    new RegExp(`(@utility\\s+)text-${escape(from)}(?=\\s*\\{)`, "gu"),
    `$1text-${to}`,
  );
};

/**
 * A page without the style: each text that carried it keeps how it looked, as its own classes;
 * under a width (`md:text-title`) its size stays as a value.
 */
export const detachTextStyleIn = (text: string, theme: string, name: string): string => {
  const own = textStyleClass(name);
  const detached = text.replace(
    /(\sclass\s*=\s*)(["'])([^"']*)\2/giu,
    (whole, head: string, quote: string, list: string) =>
      list.split(/\s+/u).includes(own)
        ? `${head}${quote}${withTextStyle(list, theme, null)}${quote}`
        : whole,
  );
  const size = readTextStyles(theme).find((style) => style.name === name)?.values["font-size"];
  return size === undefined || size === null
    ? detached
    : inlineToken(detached, `--text-${name}`, size);
};

/** How many times a text uses the style's class, at any width. */
export const textStyleUses = (text: string, name: string): number =>
  tokenUses(text, `--text-${name}`);

/** The style a class list carries itself (no `md:` before it); null for none. */
export const textStyleOn = (
  classes: string,
  styles: ReadonlyArray<TextStyle>,
): TextStyle | null => {
  const tokens = new Set(classes.split(/\s+/u));
  return styles.find((style) => tokens.has(textStyleClass(style.name))) ?? null;
};

/**
 * What a text with a style sets itself beside it: each of the style's properties one of its other
 * classes or its `style` attribute sets, in the inspector's order. A class under a width or a state
 * (`md:`, `hover:`) is how it answers that width or act, never a departure from how it stands.
 */
export const departuresOf = (
  classes: string,
  inline: string,
  theme: string | null,
  style: TextStyle,
): ReadonlyArray<TextStyleProperty> => {
  const tailwind = tailwindClasses(theme);
  const own = textStyleClass(style.name);
  const tokens = classes
    .split(/\s+/u)
    .filter((token) => token !== "" && token !== own && splitVariants(token).variants === "");
  return TEXT_STYLE_PROPERTIES.filter(
    (property) =>
      new RegExp(`(?:^|;)\\s*${property}\\s*:`, "u").test(inline) ||
      tokens.some((token) =>
        probesFor(property).some((probe) => tailwind.isReplacedBy(token, probe)),
      ),
  );
};

/**
 * A text's classes given the style `next`: the style it had goes, and with it every class that sets
 * what a style holds, so it stands as the style is (a `md:` size too). `next` null takes the style
 * off and writes what it showed as the text's own, beside what it already set itself.
 */
export const withTextStyle = (
  classes: string,
  theme: string | null,
  next: string | null,
): string => {
  const styles = readTextStyles(theme ?? "");
  const tailwind = tailwindClasses(theme);
  const had = textStyleOn(classes, styles);
  const without = classes
    .split(/\s+/u)
    .filter((token) => token !== "" && !(had !== null && token === textStyleClass(had.name)))
    .join(" ");
  if (next === null) {
    if (had === null) return classes;
    const kept = new Set(departuresOf(classes, "", theme, had));
    const own = Object.fromEntries(
      TEXT_STYLE_PROPERTIES.flatMap((property) => {
        const value = had.values[property];
        return value === null || kept.has(property) ? [] : [[property, value]];
      }),
    );
    return editClasses(without, own, tailwind, 0);
  }
  const cleared = editClasses(
    without,
    Object.fromEntries(TEXT_STYLE_PROPERTIES.map((property) => [property, null])),
    tailwind,
    // Every width's: a style given stands as it is on a phone and a desktop alike.
    Number.MAX_SAFE_INTEGER,
  );
  return [textStyleClass(next), ...cleared.split(/\s+/u).filter((token) => token !== "")].join(" ");
};

/**
 * The theme for a stylesheet whose variables are plain `:root` ones (a React export's): there no
 * `@theme` gives `text-<name>` its size, so each style's utility sets every value itself, a class
 * beside it still winning as Tailwind's own does.
 */
export const wholeTextStyles = (theme: string, css: string): string => {
  let out = css;
  for (const style of readTextStyles(theme)) {
    const variable = (property: TextStyleProperty) =>
      `var(${textStyleVariable(style.name, property)})`;
    const lines = [
      `  font-size: ${variable("font-size")};`,
      ...(
        [
          ["line-height", "--tw-leading"],
          ["letter-spacing", "--tw-tracking"],
          ["font-weight", "--tw-font-weight"],
        ] as const
      ).flatMap(([property, own]) =>
        style.values[property] === null
          ? []
          : [`  ${property}: var(${own}, ${variable(property)});`],
      ),
      ...OWN.flatMap((property) =>
        style.values[property] === null ? [] : [`  ${property}: ${variable(property)};`],
      ),
    ];
    const block = `@utility text-${style.name} {\n${lines.join("\n")}\n}`;
    const standing = utilityOf(out, style.name);
    out =
      standing === null
        ? `${out.trimEnd()}\n\n${block}`
        : `${out.slice(0, standing.start)}${block}${out.slice(standing.end)}`;
  }
  return out;
};

/**
 * A design's theme once the app's variables came into it: each of the app's text styles stands
 * whole, its face and case too where the app's own utility states them (`font-family:
 * var(--font-display)`), so the design draws the app's own type classes as the app does.
 */
export const withAppTextStyles = (design: string, app: string): string => {
  let out = design;
  const own = readTextStyles(design);
  for (const style of readTextStyles(app)) {
    const here = own.find((each) => each.name === style.name);
    if (here === undefined) continue;
    const values = { ...here.values };
    for (const property of TEXT_STYLE_PROPERTIES) values[property] ??= style.values[property];
    out = writeTextStyle(out, { name: style.name, values });
  }
  return out;
};
