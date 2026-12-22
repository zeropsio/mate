import { expect, it } from "vite-plus/test";

import { foldTiles } from "./addresses/tileRow.logic";

/** Parts by name: `app` a part the change changed, `app-` one it brings along, `app*` main's. */
const parts = (...names: ReadonlyArray<string>) =>
  names.map((name) =>
    name.endsWith("*")
      ? { key: name.slice(0, -1), changed: false, main: true }
      : name.endsWith("-")
        ? { key: name.slice(0, -1), changed: false }
        : { key: name, changed: true },
  );
const place = (...names: ReadonlyArray<string>) => names.map((key) => ({ key }));
const keys = (list: ReadonlyArray<{ readonly key: string }>) => list.map(({ key }) => key);
const folded = (
  row: ReadonlyArray<{ readonly key: string; readonly changed?: boolean; readonly main?: boolean }>,
  cap = 3,
) => {
  const { shown, also, beside } = foldTiles(row, cap);
  return [keys(shown), keys(also), keys(beside)];
};

// witness: apps/web/src/components/zerops/addresses/tileRow.logic.ts |     shown: [...shown, ...(also.length === 1 ? also : []), ...(beside.length === 1 ? beside : [])], →     shown: [...shown, ...(beside.length === 1 ? beside : [])],
it("MN-TILEFOLD: A row of tiles shows the front door first and at most three tiles, a change's row its changed parts before the rest of its own, every other part behind one +N, never a +N of one, and its Mate's main after them, one part as its tile and several behind their own door; breaks: a fourth part hides behind a +1 press, or main's parts fill the row before the change's", () => {
  expect([
    folded(place("app")),
    folded(place("app", "api", "admin")),
    folded(place("app", "api", "admin", "docs")),
    folded(place("app", "api", "admin", "docs", "auth")),
    folded(place("app", "api", "admin", "docs", "auth"), 2),
    folded(parts("app", "api", "admin-", "docs-")),
    folded(parts("app-", "api", "admin-")),
    folded(parts("app", "api", "billing", "search", "admin-", "docs-")),
    folded(parts("app", "api*")),
    folded(parts("api*", "app", "admin*")),
    folded(parts("app*", "api*")),
  ]).toEqual([
    [["app"], [], []],
    [["app", "api", "admin"], [], []],
    [["app", "api", "admin", "docs"], [], []],
    [["app", "api", "admin"], ["docs", "auth"], []],
    [["app", "api"], ["admin", "docs", "auth"], []],
    [["app", "api", "admin", "docs"], [], []],
    [["app", "api", "admin"], [], []],
    [["app", "api", "billing"], ["search", "admin", "docs"], []],
    [["app", "api"], [], []],
    [["app"], [], ["api", "admin"]],
    [["app", "api"], [], []],
  ]);
});
