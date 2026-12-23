import { expect, it } from "vite-plus/test";

import { aimPictures, pictureSize } from "./incoming";

// witness: apps/web/src/components/zerops/designs/canvas/incoming.ts |       return { kind: "into", screen: selection.screen, parent: node, index: holder.children }; →       return { kind: "held" };
it("CNV-PICTURE-LANDS: A picture picked goes into the frame selected as its last thing, into the middle of the screen selected, else waits for the next press; at its own shape, never wider than its page, never 0 by 0; breaks: a picked photo lands outside the frame the person chose, or stands 0 by 0 and nothing shows", () => {
  const screens = { "home.html": { x: 0, y: 0, width: 1440, height: 2400 } };
  const holder = (_screen: string, node: string) => (node === "hero" ? { children: 3 } : null);
  const screenBox = (screen: string) => screens[screen as keyof typeof screens] ?? null;
  expect(
    aimPictures({
      selection: { kind: "nodes", screen: "home.html", nodes: ["hero"] },
      holder,
      screenBox,
    }),
  ).toEqual({ kind: "into", screen: "home.html", parent: "hero", index: 3 });
  expect(
    aimPictures({ selection: { kind: "screens", screens: ["home.html"] }, holder, screenBox }),
  ).toEqual({ kind: "middle", at: { x: 720, y: 450 } });
  // A text selected takes nothing in: the pictures wait for the next press.
  expect(
    aimPictures({
      selection: { kind: "nodes", screen: "home.html", nodes: ["title"] },
      holder,
      screenBox,
    }),
  ).toEqual({ kind: "held" });
  // Its own shape, no wider than the page; one the browser cannot measure still has a size.
  expect(pictureSize({ width: 3000, height: 2000 }, 1440)).toEqual({ width: 1440, height: 960 });
  expect(pictureSize({ width: 400, height: 300 }, 1440)).toEqual({ width: 400, height: 300 });
  expect(pictureSize(null, 390).width).toBe(390);
  expect(pictureSize({ width: 3000, height: 2000 }, 1440, { width: 300, height: 200 })).toEqual({
    width: 300,
    height: 200,
  });
});
