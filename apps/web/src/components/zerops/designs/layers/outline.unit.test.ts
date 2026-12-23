import { expect, it } from "vite-plus/test";

import { listScreens } from "./outline";

// witness: apps/web/src/components/zerops/designs/layers/outline.ts | ordered.push(...placed.slice(from, to).toSorted((a, b) => places.get(a)!.x - places.get(b)!.x)); → ordered.push(...placed.slice(from, to));
it("LYR-SCREEN-ORDER: The layers list a design's screens as the canvas is read, its rows from the top and each from the left by where the screens stand, a screen's versions under it and a phone's screen after its desktop's, a screen with no place last; breaks: the list runs by file name, so Cart stands before Home and nobody finds a screen where it is on the canvas", () => {
  const places = new Map(
    Object.entries({
      "home.html": { x: 0, y: 0 },
      "product.html": { x: 1560, y: 40 },
      "cart.html": { x: 3120, y: 0 },
      "checkout.html": { x: 0, y: 2400 },
      "home-phone.html": { x: 6240, y: 0 },
      "order-phone.html": { x: 1560, y: 2400 },
      "home.v2.html": { x: 9000, y: 0 },
    }),
  );
  const listed = listScreens(
    [
      "cart.html",
      "checkout.html",
      "home-phone.html",
      "home.html",
      "home.v2.html",
      "order-phone.html",
      "product.html",
      "zz-new.html",
    ],
    places,
    [{ base: "home.html", members: ["home.html", "home.v2.html"] }],
  );
  expect(listed.map((screen) => `${screen.version ? "version " : ""}${screen.file}`)).toEqual([
    "home.html",
    "version home.v2.html",
    "home-phone.html",
    "product.html",
    "cart.html",
    "checkout.html",
    "order-phone.html",
    "zz-new.html",
  ]);
});
