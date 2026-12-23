/**
 * What a colour picked from the screen is in the design's own words: the variable that has it in
 * the theme the canvas shows, when one does. A picked colour is the screen's pixel, so a variable
 * counts as having it within a step of rounding on each channel.
 */
import type { DesignToken } from "@t3tools/shared/design/model";

import { parseColor } from "~/components/ui/color.logic";

/** How far apart two colours may stand on any channel, 0–1, and still be the same picked colour. */
const SAME = 2.5 / 255;

/** The colour variable whose value in `theme` (null: the base) is `picked`; the nearest if several. */
export function variableOfColour(
  picked: string,
  tokens: ReadonlyArray<DesignToken>,
  theme: string | null,
): DesignToken | null {
  const colour = parseColor(picked);
  if (colour === null) return null;
  let best: { token: DesignToken; distance: number } | null = null;
  for (const token of tokens) {
    if (token.kind !== "color") continue;
    const value = parseColor((theme === null ? undefined : token.themes[theme]) ?? token.value);
    if (value === null || value.a < 0.999) continue;
    const distance = Math.max(
      Math.abs(value.r - colour.r),
      Math.abs(value.g - colour.g),
      Math.abs(value.b - colour.b),
    );
    if (distance <= SAME && (best === null || distance < best.distance)) best = { token, distance };
  }
  return best?.token ?? null;
}
