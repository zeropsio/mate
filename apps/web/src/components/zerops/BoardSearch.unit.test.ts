import { expect, it } from "vite-plus/test";

import { boardSearch } from "./projectAutomation/boardSearch";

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
