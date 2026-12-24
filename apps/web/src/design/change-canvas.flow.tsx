import { ReviewCanvasView } from "~/components/zerops/designs/review/ReviewCanvas";

import { changeCanvasScene, COLOURS_PAGES, draft, page, PAGES } from "./change-canvas.fixtures";
import states from "./change-canvas.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ReviewCanvasView,
  frame: "page",
  states: {
    pages: changeCanvasScene(PAGES),
    colours: changeCanvasScene(COLOURS_PAGES),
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
    "sign-in": changeCanvasScene(PAGES, { reads: "signIn" }),
    older: changeCanvasScene(PAGES, { reads: "older" }),
    reading: changeCanvasScene(PAGES, { reads: "reading" }),
    whole: changeCanvasScene(PAGES.slice(1), { whole: ["app:desktop"] }),
  },
});
