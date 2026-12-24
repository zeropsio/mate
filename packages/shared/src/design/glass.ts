/**
 * Glass, the one way a design's element is made of glass: a background blur that lifts colour,
 * with a faint tint, a light edge along its top and a thin light line round it, each only where
 * the element has none of its own. The inspector's Glass and a Figma file's glass both write it.
 */

/** The backdrop filter for glass of `blur` px; null takes glass away (and any other backdrop). */
export const writeGlass = (blur: number | null): string | null =>
  blur === null ? null : `blur(${Math.round(blur)}px) saturate(1.8)`;

/** What glass also sets when it comes, each only where the element has none of its own. */
export const GLASS_TINT = "rgb(255 255 255 / 0.14)";
export const GLASS_EDGE = "inset 0 1px 0 0 rgb(255 255 255 / 0.35)";
export const GLASS_LINE = "1px solid rgb(255 255 255 / 0.22)";

/** How glass of `blur` px is written on an element, by what the element already has. */
export function glassStyle(
  blur: number,
  own: {
    /** It paints a ground of its own: glass takes no tint. */
    readonly filled: boolean;
    /** Its shadows as CSS writes them, none for none; an inset one is its own edge. */
    readonly shadows: string | null;
    readonly hasInsetShadow: boolean;
    /** It has a line round it of its own. */
    readonly stroked: boolean;
  },
): Readonly<Record<string, string>> {
  return {
    "backdrop-filter": writeGlass(blur)!,
    ...(own.filled ? {} : { "background-color": GLASS_TINT }),
    ...(own.hasInsetShadow
      ? {}
      : { "box-shadow": own.shadows === null ? GLASS_EDGE : `${GLASS_EDGE}, ${own.shadows}` }),
    ...(own.stroked ? {} : { border: GLASS_LINE }),
  };
}
