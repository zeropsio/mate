import { expect, it } from "vite-plus/test";

import { searchMates } from "./projectAutomation/boardSearch";

// witness: apps/web/src/components/zerops/projectAutomation/boardSearch.ts | split(",") → split(";")
it("MN-BOARDMATES: The Board's address names the Mates whose work alone it shows, one or several, once each, and none for everyone's; breaks: a link to two Mates' work opens an empty Board", () => {
  expect([searchMates(undefined), searchMates("a"), searchMates("a,b,,a")]).toEqual([
    [],
    ["a"],
    ["a", "b"],
  ]);
});
