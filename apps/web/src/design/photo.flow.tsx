import { OpenPhotoEditor } from "~/components/zerops/designs/photo/photoEditorLazy";

import { defineFlow } from "./mount";
import states from "./photo.states";

// The editor's own code comes as it does in the app: when it is opened.
export default defineFlow(states, {
  view: OpenPhotoEditor,
  frame: "page",
  states: { empty: {} },
});
