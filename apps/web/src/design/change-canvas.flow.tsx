import { ReviewCanvas } from "~/components/zerops/designs/review/ReviewCanvas";

import { changeCanvasScene, draft, page, PAGES } from "./change-canvas.fixtures";
import states from "./change-canvas.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ReviewCanvas,
  frame: "page",
  states: {
    pages: changeCanvasScene(PAGES),
    "no-before": changeCanvasScene([
      page("docs", "docs", "/", { now: { copy: "Merged app", at: { kind: "none" } } }),
    ]),
    asleep: changeCanvasScene([
      page("app", "app", "/", {
        change: {
          copy: "Draft #12",
          at: {
            kind: "asleep",
            address: { ...draft, open: false, answers: "unknown", sleep: "asleep" },
          },
        },
      }),
    ]),
    "no-mate": changeCanvasScene(PAGES, { alone: true }),
  },
});
