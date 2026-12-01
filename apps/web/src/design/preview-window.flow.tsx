import type { ComponentProps } from "react";
import { AppSidebarLayout } from "~/components/AppSidebarLayout";
import { PreviewWindowPage } from "~/components/zerops/previewWindow/PreviewWindowPage";
import type { PreviewWindowView } from "~/components/zerops/previewWindow/previewWindow.logic";
import { defineFlow } from "./mount";
import { previewWindowFixtures } from "./preview-window.fixtures";
import states from "./preview-window.states";

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof AppSidebarLayout>,
  PreviewWindowView["kind"]
>(states, {
  view: AppSidebarLayout,
  frame: "page",
  states: previewWindowFixtures(PreviewWindowPage),
});
