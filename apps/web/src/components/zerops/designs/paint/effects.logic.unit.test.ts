import { expect, it } from "vite-plus/test";

import { maskedShadowEdits, readDropShadows, writeDropShadows } from "./effects.logic";

const shadow = { inset: false, x: 0, y: 8, blur: 24, spread: 0, color: "rgb(0 0 0 / 20%)" };

// witness: apps/web/src/components/zerops/designs/paint/effects.logic.ts | if (filter === null) return [{ kind: "unwrap", node: holder }]; → if (filter === null) return [{ kind: "style", nodes: [holder], set: { filter: null } }];
it("PNT-MASKSHADOW: A masked element's shadow stands on a wrapper made with the first shadow, changed while some stay and gone with the last, read back from its drop-shadows", () => {
  expect(maskedShadowEdits("n4", null, [shadow])).toEqual([
    {
      kind: "wrap",
      nodes: ["n4"],
      style: { filter: "drop-shadow(0px 8px 24px rgb(0 0 0 / 20%))" },
    },
  ]);
  expect(maskedShadowEdits("n4", "n3", [shadow, { ...shadow, x: 4 }])).toEqual([
    {
      kind: "style",
      nodes: ["n3"],
      set: {
        filter:
          "drop-shadow(0px 8px 24px rgb(0 0 0 / 20%)) drop-shadow(4px 8px 24px rgb(0 0 0 / 20%))",
      },
    },
  ]);
  expect(maskedShadowEdits("n4", "n3", [])).toEqual([{ kind: "unwrap", node: "n3" }]);
  expect(maskedShadowEdits("n4", null, [])).toEqual([]);
  expect(writeDropShadows([{ ...shadow, inset: true }])).toBeNull();
  expect(readDropShadows("drop-shadow(rgba(0, 0, 0, 0.2) 0px 8px 24px) blur(2px)")).toEqual([
    { ...shadow, color: "rgba(0, 0, 0, 0.2)" },
  ]);
});
