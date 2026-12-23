import { expect, it } from "vite-plus/test";

import { maskedShadowEdits, readDropShadows, writeDropShadows } from "./effects.logic";

const shadow = { inset: false, x: 0, y: 8, blur: 24, spread: 0, color: "rgb(0 0 0 / 20%)" };
const group =
  '<div class="relative col-span-2 self-end mt-4 h-72 [clip-path:inset(0_round_24px)]"><h2 data-mask class="invisible">Glow</h2></div>';
const standing = {
  element: "n4",
  holder: null,
  parent: "n2",
  index: 1,
  markup: group,
  holderClasses: "",
};
const wrapped = {
  ...standing,
  holder: "n4",
  holderClasses:
    "grid [filter:drop-shadow(0px_8px_24px_rgb(0_0_0_/_20%))] col-span-2 self-end mt-4",
  markup:
    '<div class="relative h-72 [clip-path:inset(0_round_24px)]"><h2 data-mask class="invisible">Glow</h2></div>',
};

// witness: apps/web/src/components/zerops/designs/paint/effects.logic.ts | return `<div class="${["grid", filterClass(filter), ...place].join(" ")}">${withClasses(child.trim(), own)}</div>`; → return `<div class="${["grid", filterClass(filter)].join(" ")}">${child.trim()}</div>`;
it("PNT-MASKSHADOW: A masked element's shadow stands on a wrapper made with the first shadow and gone with the last, which holds the element's place in its parent (its cell, self, margin) and a grid that stretches it as before, so adding or taking off a shadow moves nothing", () => {
  expect(maskedShadowEdits(standing, [shadow])).toEqual([
    { kind: "remove", nodes: ["n4"] },
    {
      kind: "insert",
      parent: "n2",
      index: 1,
      html: `<div class="grid [filter:drop-shadow(0px_8px_24px_rgb(0_0_0_/_20%))] col-span-2 self-end mt-4">${wrapped.markup}</div>`,
    },
  ]);
  expect(maskedShadowEdits(wrapped, [shadow, { ...shadow, x: 4 }])).toEqual([
    {
      kind: "attribute",
      nodes: ["n4"],
      name: "class",
      value:
        "grid [filter:drop-shadow(0px_8px_24px_rgb(0_0_0_/_20%))_drop-shadow(4px_8px_24px_rgb(0_0_0_/_20%))] col-span-2 self-end mt-4",
    },
  ]);
  expect(maskedShadowEdits(wrapped, [])).toEqual([
    { kind: "remove", nodes: ["n4"] },
    {
      kind: "insert",
      parent: "n2",
      index: 1,
      html: '<div class="col-span-2 self-end mt-4 relative h-72 [clip-path:inset(0_round_24px)]"><h2 data-mask class="invisible">Glow</h2></div>',
    },
  ]);
  expect(maskedShadowEdits(standing, [])).toEqual([]);
  expect(writeDropShadows([{ ...shadow, inset: true }])).toBeNull();
  expect(readDropShadows("drop-shadow(rgba(0, 0, 0, 0.2) 0px 8px 24px) blur(2px)")).toEqual([
    { ...shadow, color: "rgba(0, 0, 0, 0.2)" },
  ]);
});
