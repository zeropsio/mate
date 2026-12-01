import { PreviewWindowPage } from "~/components/zerops/previewWindow/PreviewWindowPage";
import type { PreviewWindowView } from "~/components/zerops/previewWindow/previewWindow.logic";
import { defineFlow } from "./mount";
import { previewWindowFixtures, type PreviewWindowProps } from "./preview-window.fixtures";
import states from "./preview-window.states";

export default defineFlow<
  (typeof states.states)[number],
  PreviewWindowProps,
  PreviewWindowView["kind"]
>(states, {
  view: PreviewWindowPage,
  frame: "page",
  states: previewWindowFixtures,
});
