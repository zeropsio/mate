import { expect, it } from "vite-plus/test";

import { readScreen } from "@t3tools/shared/design/tree";

import { followIdentity, listScreens, placesAfterMove, rowsAfterMove } from "./outline";

// witness: apps/web/src/components/zerops/designs/layers/outline.ts | files: placed.slice(from, to).toSorted((a, b) => places.get(a)!.x - places.get(b)!.x), → files: placed.slice(from, to),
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

// witness: apps/web/src/components/zerops/designs/layers/outline.ts | x += now.width + gap; → x += gap;
it("LYR-SCREEN-MOVE: A screen dragged in the layers to stand before another takes that place in the other's row on the canvas, the row it left closing up and the row it joins making room by each screen's own width, and only the screens that move are written; breaks: a moved screen lands on top of its neighbour, or a wide screen leaves a hole where it stood", () => {
  const places = new Map(
    Object.entries({
      "home.html": { x: 0, y: 0, width: 1440 },
      "phone.html": { x: 1560, y: 0, width: 390 },
      "cart.html": { x: 2070, y: 0, width: 1440 },
      "checkout.html": { x: 0, y: 2400, width: 1440 },
    }),
  );
  // Cart goes before the phone: the phone makes room by cart's width.
  expect(Object.fromEntries(placesAfterMove(places, "cart.html", "phone.html", 120))).toEqual({
    "cart.html": { x: 1560, y: 0 },
    "phone.html": { x: 3120, y: 0 },
  });
  // Home goes after the last: its row closes up, the last row takes it at its end.
  expect(Object.fromEntries(placesAfterMove(places, "home.html", null, 120))).toEqual({
    "phone.html": { x: 0, y: 0 },
    "cart.html": { x: 510, y: 0 },
    "home.html": { x: 1560, y: 2400 },
  });
});

// witness: apps/web/src/components/zerops/designs/layers/outline.ts | const gap = before === null ? members.length : members.indexOf(before); → const gap = before === null ? 0 : members.indexOf(before);
it("LYR-SCREEN-ROW: A screen that stands in a row and is dragged in the layers takes the row of the screen it is dropped before and the place before it, or the end of the last row, the row's members numbered anew and no screen given a place; dropped before a screen a person placed it is no move of rows; breaks: every screen of a flowing design gets a fixed place at the first reorder, and the design stops making room as its screens grow", () => {
  const rows = {
    "home.html": { at: 100, n: 1 },
    "product.html": { at: 100, n: 2 },
    "cart.html": { at: 200, n: 1 },
    "checkout.html": { at: 200, n: 2 },
  };
  const flowing = ["home.html", "product.html", "cart.html", "checkout.html", "new.html"];
  // Checkout goes before Product: it joins the first row, between its two screens.
  expect(rowsAfterMove({ rows, flowing, moved: "checkout.html", before: "product.html" })).toEqual({
    "home.html": { at: 100, n: 1 },
    "checkout.html": { at: 100, n: 2 },
    "product.html": { at: 100, n: 3 },
    "cart.html": { at: 200, n: 1 },
  });
  // Home goes after the last: the last row's end, after the screen whose row is not written yet.
  expect(rowsAfterMove({ rows, flowing, moved: "home.html", before: null })).toEqual({
    "product.html": { at: 100, n: 2 },
    "cart.html": { at: 200, n: 1 },
    "checkout.html": { at: 200, n: 2 },
    "new.html": { at: 200, n: 3 },
    "home.html": { at: 200, n: 4 },
  });
  expect(rowsAfterMove({ rows, flowing, moved: "home.html", before: "placed.html" })).toBeNull();
});

// witness: apps/web/src/components/zerops/designs/layers/outline.ts |   if (before !== null && byIds !== null) →   if (before !== null && byIds !== null && false)
it("LYR-ROWBYID: Of three alike lines, Ana's row is the second, and Ben deletes the first: her row stays on her line; with her own line deleted, her row is on none; breaks: her row and the name she writes in it go to another alike line", () => {
  const text = `<title>Home</title>\n<body>\n  <p>Same</p>\n  <p>Same</p>\n  <p>Same</p>\n</body>\n`;
  const after = `<title>Home</title>\n<body>\n  <p>Same</p>\n  <p>Same</p>\n</body>\n`;
  let counter = 0;
  const next = () => (counter += 1);
  const lines = (tree: ReturnType<typeof readScreen>) =>
    [...tree.nodes.values()].filter((node) => node.tag === "p").map((node) => node.id);
  const tree = readScreen(text);
  const first = followIdentity(null, tree, text, ["a", "b", "c"], next);
  const hers = first.uidOf.get(lines(tree)[1]!)!;
  const wasFirstGone = followIdentity(first, readScreen(after), after, ["b", "c"], next);
  const wasHersGone = followIdentity(first, readScreen(after), after, ["a", "c"], next);
  expect([
    lines(wasFirstGone.tree).indexOf(wasFirstGone.nodeOf.get(hers)!),
    wasHersGone.nodeOf.get(hers) ?? "gone",
  ]).toEqual([0, "gone"]);
});
