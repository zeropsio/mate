import { expect, it } from "vite-plus/test";

import { heal } from "./photoHeal.logic";

/** Rough grey ground (light and dark by turns, always the same), an even orange square on it. */
function thingOnRoughGround() {
  const side = 200;
  const pixels = new Uint8Array(side * side * 4);
  const mask = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = y * side + x;
      const rough = 110 + Math.round(45 * Math.sin(x * 0.55) * Math.cos(y * 0.4 + x * 0.1));
      const thing = Math.abs(x - 100) < 10 && Math.abs(y - 100) < 10;
      pixels.set(thing ? [200, 95, 50, 255] : [rough, rough, rough, 255], i * 4);
      mask[i] = Math.hypot(x - 100, y - 100) < 20 ? 255 : 0;
    }
  return { pixels, mask, w: side, h: side };
}

// witness: apps/web/src/components/zerops/designs/photo/photoHeal.logic.ts | strange.share(0, 0) <= STRANGE → strange.share(0, 0) <= 1
it("PHO-THING: Healing over a thing of another colour takes it away and leaves only the ground round it, rough ground too", () => {
  const { pixels, mask, w, h } = thingOnRoughGround();
  const healed = heal({ pixels, mask, w, h }).pixels;
  let coloured = 0;
  for (let i = 0; i < w * h; i++)
    if (Math.abs(healed[i * 4]! - healed[i * 4 + 2]!) > 12) coloured++;
  expect(coloured).toBe(0);
});
