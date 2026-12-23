import { DesignCanvas } from "~/components/zerops/designs/canvas/DesignCanvas";

import { defineFlow } from "./mount";
import { peopleScene } from "./people.fixtures";
import states from "./people.states";

export default defineFlow(states, {
  view: DesignCanvas,
  frame: "page",
  states: {
    walk: peopleScene("walk"),
    several: peopleScene("several"),
    live: peopleScene("live"),
    asked: peopleScene("asked"),
    start: peopleScene("start"),
    visit: peopleScene("visit"),
    "view-only": peopleScene("view-only"),
  },
});
