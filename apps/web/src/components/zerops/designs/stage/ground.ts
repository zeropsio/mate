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
