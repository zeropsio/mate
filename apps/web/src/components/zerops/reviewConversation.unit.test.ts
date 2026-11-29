import { expect, it } from "vite-plus/test";

import { remarkFold } from "./review/ZeropsReview.logic";

// witness: apps/web/src/components/zerops/review/ZeropsReview.logic.ts | input.total > DIALOG_REMARKS_SHOWN + 1 → input.total > DIALOG_REMARKS_SHOWN + 2
it("MN242: The review dialog shows the newest three of five or more comments until the reader opens the earlier ones, and the change page shows all comments; breaks: a long conversation pushes the sheet's presses out of the dialog", () => {
  expect({
    four: remarkFold({ frame: "dialog", total: 4, all: false }).hidden,
    five: remarkFold({ frame: "dialog", total: 5, all: false }).hidden,
    expanded: remarkFold({ frame: "dialog", total: 5, all: true }).hidden,
    page: remarkFold({ frame: "page", total: 5, all: false }).hidden,
  }).toEqual({ four: 0, five: 2, expanded: 0, page: 0 });
});
