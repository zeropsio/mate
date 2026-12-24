import {
  DesignCanvas,
  type DesignCanvasProps,
} from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";

import { playScene } from "./play.fixtures";
import states from "./play.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  // The canvas as the app opens it, its hand in.
  view: (props: DesignCanvasProps) => <DesignCanvas {...props} hand={canvasHand} />,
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
