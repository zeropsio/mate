import {
  DesignCanvas,
  type DesignCanvasProps,
} from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";

import { defineFlow } from "./mount";
import { peopleScene } from "./people.fixtures";
import states from "./people.states";

export default defineFlow(states, {
  // The canvas as the app opens it, its hand in.
  view: (props: DesignCanvasProps) => <DesignCanvas {...props} hand={canvasHand} />,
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
