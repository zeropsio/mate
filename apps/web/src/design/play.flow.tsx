import { DesignCanvas } from "~/components/zerops/designs/canvas/DesignCanvas";

import { playScene } from "./play.fixtures";
import states from "./play.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: DesignCanvas,
  frame: "page",
  states: {
    home: playScene("home"),
    open: playScene("open"),
    phone: playScene("phone"),
    present: playScene("present"),
    presenter: playScene("presenter"),
    slides: playScene("slides"),
  },
});
