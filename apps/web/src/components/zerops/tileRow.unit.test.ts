import { expect, it } from "vite-plus/test";

import { foldTiles, tilesThatStand } from "./addresses/tileRow.logic";

/** Parts by name: `app` a part the change changed, `app-` one it brings along unchanged. */
const parts = (...names: ReadonlyArray<string>) =>
  names.map((name) =>
    name.endsWith("-") ? { key: name.slice(0, -1), changed: false } : { key: name, changed: true },
  );
const place = (...names: ReadonlyArray<string>) => names.map((key) => ({ key }));
const keys = (list: ReadonlyArray<{ readonly key: string }>) => list.map(({ key }) => key);
const folded = (
  row: ReadonlyArray<{ readonly key: string; readonly changed?: boolean }>,
  cap = 3,
) => {
  const { shown, also, beside } = foldTiles(row, cap);
  return [keys(shown), keys(also), keys(beside)];
};

// witness: apps/web/src/components/zerops/addresses/tileRow.logic.ts |   if (also.length + beside.length === 1) →   if (also.length + beside.length === 0)
it("MN-TILEFOLD: A row of tiles shows the front door first and at most three tiles, a change's row its changed parts, every other part behind one +N, and never a +N of one; breaks: a fourth part hides behind a +1 press", () => {
  expect([
    folded(place("app")),
    folded(place("app", "api", "admin")),
    folded(place("app", "api", "admin", "docs")),
    folded(place("app", "api", "admin", "docs", "auth")),
    folded(place("app", "api", "admin", "docs", "auth"), 2),
    folded(parts("app", "api", "admin-", "docs-")),
    folded(parts("app-", "api", "admin-")),
    folded(parts("app", "api", "billing", "search", "admin-", "docs-")),
  ]).toEqual([
    [["app"], [], []],
    [["app", "api", "admin"], [], []],
    [["app", "api", "admin", "docs"], [], []],
    [["app", "api", "admin"], ["docs", "auth"], []],
    [["app", "api"], ["admin", "docs", "auth"], []],
    [["app", "api"], [], ["admin", "docs"]],
    [["app", "api", "admin"], [], []],
    [["app", "api", "billing"], ["search"], ["admin", "docs"]],
  ]);
});

// witness: apps/web/src/components/zerops/addresses/tileRow.logic.ts | if (seats > 1 && failed >= seats) → if (failed > seats)
it("MN-TILEFAILED: A part that did not build takes the last seat before +N where it would fold behind it, and keeps its own seat where the row has one; the front door still leads; breaks: a change's check fails and the part that failed hides behind +2", () => {
  const row = (...failed: ReadonlyArray<string>) =>
    ["app", "api", "admin", "docs", "auth"].map((key) => ({
      key,
      ...(failed.includes(key) ? { mark: "failed" as const } : {}),
    }));
  expect([folded(row("docs")), folded(row("auth")), folded(row("api"))]).toEqual([
    [["app", "api", "docs"], ["admin", "auth"], []],
    [["app", "api", "auth"], ["admin", "docs"], []],
    [["app", "api", "admin"], ["docs", "auth"], []],
  ]);
});

// witness: apps/web/src/components/zerops/addresses/tileRow.logic.ts | (fold.behind ? input.gap + input.more : 0) → 0
it("MN-TILESSTAND: A card's one-line row of a Draft's five parts shows as many tiles as stand with their names whole beside its +N, at most its cap: two in 300 px, one where the second would push +N out, the front door alone where even it is cut, three where the row holds them, and a tile not measured yet is drawn to be measured; breaks: a 365 px chat shows three tiles cut to a dot, two letters and five", () => {
  // Tiles of 85, 142 and 179 px whole, 8 px apart, a +N of 56; five parts, so +N stands at caps 1 to 3.
  const stand = (room: number) =>
    tilesThatStand({
      room,
      gap: 8,
      more: 56,
      folds: [
        { widths: [85], behind: true },
        { widths: [85, 142], behind: true },
        { widths: [85, 142, 179], behind: true },
      ],
    });
  expect([stand(300), stand(250), stand(60), stand(600)]).toEqual([2, 1, 1, 3]);
  expect(
    tilesThatStand({
      room: 300,
      gap: 8,
      more: 56,
      folds: [
        { widths: [85], behind: true },
        { widths: [85, 142], behind: true },
        { widths: [85, 142, undefined], behind: true },
      ],
    }),
  ).toBe(3);
});
