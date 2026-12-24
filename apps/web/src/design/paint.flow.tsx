import {
  DesignCanvas,
  type DesignCanvasProps,
} from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";

import { mount, type PaintSceneKind } from "./paint.fixtures";
import states from "./paint.states";
import { defineFlow } from "./mount";

const scene = (kind: PaintSceneKind) => mount(kind);

export default defineFlow(states, {
  // The canvas as the app opens it, its hand in.
  view: (props: DesignCanvasProps) => <DesignCanvas {...props} hand={canvasHand} />,
  frame: "page",
  states: {
    hero: scene("hero"),
    layers: scene("layers"),
    picture: scene("picture"),
    photo: scene("photo"),
    chart: scene("chart"),
    effects: scene("effects"),
    masks: scene("masks"),
    forty: scene("forty"),
  },
});
