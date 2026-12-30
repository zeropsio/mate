import { PhotoEditor } from "~/components/zerops/designs/photo/PhotoEditor";

import { defineFlow } from "./mount";
import states from "./photo.states";

export default defineFlow(states, {
  view: PhotoEditor,
  frame: "page",
  states: { empty: {} },
});
