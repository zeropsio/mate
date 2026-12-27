/**
 * The ground a page paints, read from its words without drawing it: what stands in its place
 * until its picture comes. The body's own `bg-…` (`dark:bg-…` where the dark theme is shown), else
 * the document's (`<html class="bg-…">`), its value from the theme's colours; else the ground its
 * design's theme gives the document (`body { background: … }`, or a dark `color-scheme`), in the
 * page's own theme; else white, as a browser paints a document that says nothing. The app's own
 * look never decides it.
 */
import type { ScreenTree } from "@t3tools/shared/design/model";
import { pageLookOf } from "@t3tools/shared/design/system";
import { aliasOf, readTokens } from "@t3tools/shared/design/tokens";

const PLAIN: Readonly<Record<string, string>> = {
  white: "#ffffff",
  black: "#000000",
};

/** What a browser paints a document that says nothing of its ground: white, or dark's Canvas. */
export const BLANK = "#ffffff";
const BLANK_DARK = "#121212";

/** The theme's colours by variable, as a theme shows them. */
export function themeColours(
  theme: string | null,
): (name: string, shown: string | null) => string | null {
  const tokens = new Map(readTokens(theme ?? "").tokens.map((token) => [token.name, token]));
  const valueOf = (name: string, shown: string | null, depth: number): string | null => {
    const token = tokens.get(name);
    if (!token || depth > 4) return null;
    const value = (shown !== null ? token.themes[shown] : undefined) ?? token.value;
    const alias = aliasOf(value);
    return alias === null ? value.trim() || null : valueOf(alias, shown, depth + 1);
  };
  return (name, shown) => valueOf(name, shown, 0);
}

/** A design's theme as a page's ground reads it: its colours, and what it gives the document. */
export interface ThemeGround {
  readonly colours: ReturnType<typeof themeColours>;
  readonly look: { readonly background?: string; readonly scheme?: string };
}

export function pageTheme(theme: string | null): ThemeGround {
  return { colours: themeColours(theme), look: pageLookOf(theme ?? "") };
}

/** The `class` of the page's own `<html>`, where its words write one. */
const htmlClass = (text: string) => /<html\b[^>]*\bclass\s*=\s*"([^"]*)"/iu.exec(text)?.[1] ?? "";

/** The theme a page chooses for itself (`data-theme` on its body or its document), if any. */
const ownTheme = (page: { readonly tree: ScreenTree | null; readonly text: string }) => {
  const body = page.tree ? page.tree.nodes.get(page.tree.body) : undefined;
  return (
    body?.attributes.get("data-theme") ??
    /<html\b[^>]*\bdata-theme\s*=\s*"([^"]*)"/iu.exec(page.text)?.[1] ??
    null
  );
};

/** A `bg-…` among classes as a colour, or null where it names none plainly. */
function classGround(
  classes: ReadonlyArray<string>,
  colours: ReturnType<typeof themeColours>,
  shown: string | null,
): string | null {
  const named =
    (shown === "dark" ? classes.find((each) => each.startsWith("dark:bg-")) : undefined)?.slice(
      5,
    ) ?? classes.find((each) => each.startsWith("bg-"));
  if (!named) return null;
  const word = named.slice(3);
  if (word.startsWith("[") && word.endsWith("]")) {
    const value = word.slice(1, -1).replaceAll("_", " ");
    return /^(?:#|rgb|hsl|oklch|oklab|lab|lch|color\()/u.test(value) ? value : null;
  }
  // `bg-paper/90`: a see-through ground shows what is under it, not a colour to stand in.
  if (word.includes("/")) return null;
  return PLAIN[word] ?? colours(`--color-${word}`, shown);
}

export function groundOf(
  page: { readonly tree: ScreenTree | null; readonly text: string },
  theme: ThemeGround,
  shown: string | null,
): string {
  const own = ownTheme(page) ?? shown;
  const body = page.tree ? page.tree.nodes.get(page.tree.body) : undefined;
  const bodyClasses = (body?.attributes.get("class") ?? "").split(/\s+/u);
  const given =
    classGround(bodyClasses, theme.colours, own) ??
    classGround(htmlClass(page.text).split(/\s+/u), theme.colours, own);
  if (given !== null) return given;
  const { background, scheme } = theme.look;
  const variable =
    background === undefined ? undefined : /^var\(\s*(--[\w-]+)\s*\)$/u.exec(background)?.[1];
  const themed =
    background === undefined
      ? null
      : variable === undefined
        ? background
        : theme.colours(variable, own);
  if (themed !== null) return themed;
  return scheme?.trim() === "dark" ? BLANK_DARK : BLANK;
}

/** Light or dark: how a ground reads, a page's or the canvas's. */
export type Scheme = "light" | "dark";

/**
 * How a colour as CSS writes it reads: dark where it is darker than half way (`#121614`,
 * `rgb(18 22 20)`, `oklch(0.2 0 0)`); null where it says no colour plainly.
 */
export function schemeOfColour(css: string): Scheme | null {
  const value = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/u.exec(value)?.[1];
  const channels = hex
    ? (hex.length === 3 ? [...hex].map((c) => c + c) : (hex.match(/../gu) ?? [])).map(
        (pair) => Number.parseInt(pair, 16) / 255,
      )
    : /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/u
        .exec(value)
        ?.slice(1)
        .map((each) => Number(each) / 255);
  if (channels && channels.length === 3) {
    const [r, g, b] = channels as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 ? "dark" : "light";
  }
  const lightness = /^(?:ok)?l(?:ch|ab)\(\s*([\d.]+)(%?)/u.exec(value);
  if (lightness) {
    const l =
      Number(lightness[1]) / (lightness[2] === "%" ? 100 : value.startsWith("ok") ? 1 : 100);
    return l < 0.5 ? "dark" : "light";
  }
  const hsl = /^hsla?\(\s*[\d.]+(?:deg)?[\s,]+[\d.]+%[\s,]+([\d.]+)%/u.exec(value);
  if (hsl) return Number(hsl[1]) < 50 ? "dark" : "light";
  return null;
}

/** The scheme a page is shown in, as the ground it paints reads (`groundOf`). */
export function pageScheme(
  page: { readonly tree: ScreenTree | null; readonly text: string },
  theme: ThemeGround,
  shown: string | null,
): Scheme {
  const read = schemeOfColour(groundOf(page, theme, shown));
  if (read !== null) return read;
  const chosen = ownTheme(page) ?? shown;
  return chosen === "dark" || (chosen === null && theme.look.scheme?.trim() === "dark")
    ? "dark"
    : "light";
}

/**
 * Whether a loose thing stands on its page's paper where one person sees it: never a shape; words
 * only where their page is shown in another scheme than the canvas's ground as that person sees it
 * (dark words on a dark app's ground, light words on a light one, are not read). It is the
 * viewer's, never the file's: an export stands see-through.
 */
export const keepsPaper = (holdsWords: boolean, page: Scheme, ground: Scheme): boolean =>
  holdsWords && page !== ground;
