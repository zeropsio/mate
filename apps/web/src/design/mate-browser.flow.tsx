import type { ComponentProps } from "react";
import { AppSidebarLayout } from "~/components/AppSidebarLayout";
import { MateBrowser } from "~/components/zerops/mateBrowser/MateBrowser";
import type { BrowserView } from "~/components/zerops/mateBrowser/mateBrowser.logic";
import { mateBrowserFixtures } from "./mate-browser.fixtures";
import { defineFlow } from "./mount";
import states from "./mate-browser.states";

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof AppSidebarLayout>,
  BrowserView["kind"]
>(states, {
  view: AppSidebarLayout,
  frame: "page",
  states: mateBrowserFixtures(MateBrowser),
});
