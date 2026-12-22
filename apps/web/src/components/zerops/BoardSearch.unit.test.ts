import { expect, it } from "vite-plus/test";

import { boardSearch, searchMates } from "./projectAutomation/boardSearch";

// witness: apps/web/src/components/zerops/projectAutomation/boardSearch.ts | return source === undefined ? { sub: "sources", ...mate } : { sub: "sources", source, ...mate }; → return { sub: "sources", ...mate };
it("MN523: The Board's address opens its Task sources page in `?sub=sources` and one source's form in `&source=<kind>`, a kind it does not know leaving the list, and no work's sheet stands over either; breaks: a pasted form address opens the Board's lanes, or an unknown kind opens an empty form", () => {
  expect(boardSearch({ sub: "sources" })).toEqual({ sub: "sources" });
  expect(boardSearch({ sub: "sources", source: "schedule" })).toEqual({
    sub: "sources",
    source: "schedule",
  });
  expect(boardSearch({ sub: "sources", source: "fax" })).toEqual({ sub: "sources" });
  expect(boardSearch({ sub: "sources", work: "t:1" })).toEqual({ sub: "sources" });
  expect(boardSearch({ work: "t:1", source: "schedule" })).toEqual({ work: "t:1" });
  expect(boardSearch({ sub: "people" })).toEqual({});
});

// witness: apps/web/src/components/zerops/projectAutomation/boardSearch.ts | split(",") → split(";")
it("MN-BOARDMATES: The Board's address names the Mates whose work alone it shows, one or several, once each, and none for everyone's; breaks: a link to two Mates' work opens an empty Board", () => {
  expect([searchMates(undefined), searchMates("a"), searchMates("a,b,,a")]).toEqual([
    [],
    ["a"],
    ["a", "b"],
  ]);
});
