import { expect, it } from "vite-plus/test";

import { foldTiles } from "./addresses/tileRow.logic";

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
