import { expect, it } from "vite-plus/test";

import { variableOfColour } from "./eyedropper.logic";

const tokens = [
  { name: "--color-ink", kind: "color" as const, value: "#1d2420", themes: { dark: "#edf2ee" } },
  { name: "--color-brand", kind: "color" as const, value: "oklch(0.64 0.17 45)", themes: {} },
  { name: "--radius-card", kind: "length" as const, value: "14px", themes: {} },
];

// witness: apps/web/src/components/zerops/designs/paint/eyedropper.logic.ts | const value = parseColor((theme === null ? undefined : token.themes[theme]) ?? token.value); → const value = parseColor(token.value);
it("PNT-EYEDROPPER: A picked colour names the variable that has it in the theme shown, within a rounding step, and none when no variable has it", () => {
  expect(variableOfColour("#1d2421", tokens, null)?.name).toBe("--color-ink");
  expect(variableOfColour("#edf2ee", tokens, "dark")?.name).toBe("--color-ink");
  expect(variableOfColour("#edf2ee", tokens, null)).toBeNull();
  expect(variableOfColour("#123456", tokens, null)).toBeNull();
});
