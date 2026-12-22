import { expect, it } from "vite-plus/test";

import { withMateOpened } from "./matesOpened";

// witness: apps/web/src/zerops/matesOpened.ts | opened.filter((entry) => entry !== projectId) → opened
it("CDS-MATESOPENED: The Mates last opened are kept newest first, once each and no more than twenty; breaks: a Mate opened twice stands twice in the jump box's order", () => {
  expect(withMateOpened(["b", "a"], "a")).toEqual(["a", "b"]);
  const many = Array.from({ length: 20 }, (_, at) => String(at));
  expect(withMateOpened(many, "new")).toEqual(["new", ...many.slice(0, 19)]);
});
