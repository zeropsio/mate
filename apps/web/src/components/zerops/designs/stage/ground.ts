/**
 * A page's ground colour read from its words, without drawing it: what stands in its place until
 * its picture comes. The body's own `bg-…` (`dark:bg-…` where the dark theme is shown), its value
 * from the theme's colours; null where the words do not say it plainly (a palette colour of
 * Tailwind's own, a gradient, a ground a style sheet sets).
 */
import type { ScreenTree } from "@t3tools/shared/design/model";
import { aliasOf, readTokens } from "@t3tools/shared/design/tokens";

const PLAIN: Readonly<Record<string, string>> = {
  white: "#ffffff",
  black: "#000000",
};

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

export function groundOf(
  tree: ScreenTree | null,
  colours: ReturnType<typeof themeColours>,
  shown: string | null,
): string | null {
  const body = tree ? tree.nodes.get(tree.body) : undefined;
  const classes = (body?.attributes.get("class") ?? "").split(/\s+/u);
  const dark = shown === "dark";
  const named =
    (dark ? classes.find((each) => each.startsWith("dark:bg-")) : undefined)?.slice(5) ??
    classes.find((each) => each.startsWith("bg-"));
  if (!named) return null;
  const word = named.slice(3);
  if (word.startsWith("[") && word.endsWith("]")) {
    const value = word.slice(1, -1).replaceAll("_", " ");
    return /^(?:#|rgb|hsl|oklch|oklab|lab|lch|color\()/u.test(value) ? value : null;
  }
  // `bg-paper/90`: a see-through ground is the stage's under it, not a colour to stand in.
  if (word.includes("/")) return null;
  return PLAIN[word] ?? colours(`--color-${word}`, shown);
}
