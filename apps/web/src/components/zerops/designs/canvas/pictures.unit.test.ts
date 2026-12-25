import { expect, it } from "vite-plus/test";

import { createDesignSession } from "../designSession";
import { classLook, picturesFirst } from "../frame/pictures";
import type { DesignSource } from "../source";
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

// witness: apps/web/src/components/zerops/designs/designSession.ts | [...assets].map(([file, asset]) => `${file}@${asset.revision}@${asset.url}`).join("\n"); → [...assets].map(([file, asset]) => `${file}@${asset.revision}`).join("\n");
it("CNV-PICTURE-RENEWED: A picture's address the Mate renews before the old one dies reaches the canvas at once, the picture unchanged; breaks: a canvas open for hours keeps the first address and draws a broken picture once it has died", () => {
  const files = new Map([
    [
      "home.html",
      { file: "home.html", text: `<body><img src="assets/hero.png"></body>`, revision: "r0" },
    ],
  ]);
  const hero = (url: string) =>
    new Map([["assets/hero.png", { file: "assets/hero.png", revision: "a1", url }]]);
  const source: DesignSource = {
    path: "app/design/shop",
    state: "live",
    files,
    assets: hero("/api/assets/first/assets/hero.png?v=a1"),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => Promise.reject(new Error("nothing is written here")),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  };
  const store = createDesignSession(source);
  store.getState().sync(source);
  store.getState().sync({ ...source, assets: hero("/api/assets/renewed/assets/hero.png?v=a1") });
  expect(store.getState().assets.get("assets/hero.png")?.url).toBe(
    "/api/assets/renewed/assets/hero.png?v=a1",
  );
});

// witness: apps/web/src/components/zerops/designs/frame/pictures.ts |   return Promise.race([Promise.allSettled(fresh.map(load)), bound()]); →   return Promise.allSettled(fresh.map(load));
it("CNV-PICTURE-BOUND: A page whose new picture does not come is drawn once the short wait is over, and the next page does not wait for that picture again; a page that brings no new picture is drawn at once; breaks: one picture that never answers holds back everything somebody draws on the screen", async () => {
  const tried = new Set<string>();
  const never = () => new Promise<never>(() => {});
  let over = () => {};
  const bound = () =>
    new Promise<void>((done) => {
      over = done;
    });
  const shown = new Set(["/a/logo.png"]);
  const held = (address: string) => shown.has(address);
  const waiting = picturesFirst(["/a/logo.png", "/a/hero.png?v=2"], held, tried, never, bound);
  expect(waiting).not.toBeNull();
  let drawn = "held back";
  void waiting!.then(() => {
    drawn = "drawn";
  });
  over();
  for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
  expect(drawn).toBe("drawn");
  // Typed on while the picture is still not there: drawn at once.
  expect(picturesFirst(["/a/hero.png?v=2"], held, tried, never, bound)).toBeNull();
  expect(picturesFirst(["/a/logo.png"], held, tried, never, bound)).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/frame/pictures.ts | classes.replace(/url\([^)]*\)/gu, "url()"); → classes;
it("CNV-PICTURE-HELD: A box held under the hand whose ground picture somebody else replaces, or whose address the Mate renews, is still the same box to the hand; another class is another box; breaks: the box being dragged drops out of the hand when its ground changes", () => {
  const before = "relative h-64 bg-cover bg-[url(/api/assets/first/assets/hero.png?v=a1)]";
  expect(
    classLook("relative h-64 bg-cover bg-[url(/api/assets/renewed/assets/hero.png?v=b2)]"),
  ).toBe(classLook(before));
  expect(
    classLook("relative h-72 bg-cover bg-[url(/api/assets/first/assets/hero.png?v=a1)]"),
  ).not.toBe(classLook(before));
});
