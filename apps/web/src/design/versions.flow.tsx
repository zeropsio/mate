import {
  DesignCanvas,
  type DesignCanvasProps,
} from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";

import states from "./versions.states";
import { defineFlow } from "./mount";
import { versionsScene } from "./versions.fixtures";

export default defineFlow(states, {
  // The canvas as the app opens it, its hand in.
  view: (props: DesignCanvasProps) => <DesignCanvas {...props} hand={canvasHand} />,
  frame: "page",
  states: {
    ask: versionsScene("ask"),
    drawing: versionsScene("drawing"),
    drawn: versionsScene("drawn"),
    several: versionsScene("several"),
    notes: versionsScene("notes"),
    picture: versionsScene("picture"),
    "picture-claude": versionsScene("picture-claude"),
    "picture-none": versionsScene("picture-none"),
    library: versionsScene("library"),
    "library-gone": versionsScene("library-gone"),
    code: versionsScene("code"),
  },
});
