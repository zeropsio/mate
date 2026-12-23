import { expect, it } from "vite-plus/test";

import { DESIGN_STYLES, loadDesignStyle, surpriseStyle } from "./styles.ts";

// witness: packages/shared/src/design/styles.ts | const others = among.filter((style) => style.id !== after); → const others = among;
it("DSG-SURPRISE: Surprise me picks among the styles shown and never the one just shown while another is left", () => {
  const two = DESIGN_STYLES.slice(0, 2);
  expect(surpriseStyle(() => 0, two, two[0]!.id)?.id).toBe(two[1]!.id);
  expect(surpriseStyle(() => 0.99, two.slice(0, 1), two[0]!.id)?.id).toBe(two[0]!.id);
  expect(surpriseStyle(() => 0.5, [], null)).toBeNull();
});

// witness: packages/shared/src/design/styles.ts | load: () => import("./styles/cinema.ts"), → load: () => import("./styles/ma.ts"),
it("DSG-STYLESWHOLE: Every style in the list loads its own theme and a sample titled as a screen", async () => {
  const loaded = await Promise.all(DESIGN_STYLES.map((style) => loadDesignStyle(style.id)));
  const samples = new Set(loaded.map((style) => style?.sample));
  expect([
    loaded.every(
      (style) => style !== null && /<title>/u.test(style.sample) && /@theme/u.test(style.theme),
    ),
    samples.size,
  ]).toEqual([true, DESIGN_STYLES.length]);
});
