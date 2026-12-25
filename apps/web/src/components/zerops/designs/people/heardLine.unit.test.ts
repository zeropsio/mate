import { expect, it } from "vite-plus/test";

import { heardLine } from "./heardLine";

// witness: apps/web/src/components/zerops/designs/people/heardLine.ts | laid === null || laid === line ? typed : textOf(layWords([laid], [typed], [line]).runs) → typed
it("PPL-HEARD-TOGETHER: Ana types at the end of a line and Ben at its start, both at once: the line shown holds both their letters, the same line at every message, whoever spoke last; breaks: the line flickers between Ana's letters and Ben's, each covering the other's", () => {
  const page = "Fresh bread daily";
  const ana = { laid: page, typed: "Fresh bread daily a34" };
  const ben = { laid: page, typed: "c34 Fresh bread daily" };
  expect(heardLine(page, [ana, ben])).toBe("c34 Fresh bread daily a34");
  // Ana goes on typing; Ben's letters stay.
  expect(heardLine(page, [{ ...ana, typed: "Fresh bread daily a345" }, ben])).toBe(
    "c34 Fresh bread daily a345",
  );
  // Ana's words saved meanwhile, Ben still typing: hers stand once.
  expect(heardLine("Fresh bread daily a34", [ana, ben])).toBe("c34 Fresh bread daily a34");
  // Nobody typing: the page's own words.
  expect(heardLine(page, [])).toBe(page);
});
