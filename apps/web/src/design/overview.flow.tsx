import type { MenuTreeState } from "@t3tools/client-runtime/data";

import { ZeropsProjectsPage } from "~/components/zerops/ZeropsProjectsPage";

import { defineFlow } from "./mount";
import { overviewFixtures, type OverviewProps } from "./overview.fixtures";
import states from "./overview.states";

export default defineFlow<(typeof states.states)[number], OverviewProps, MenuTreeState>(states, {
  view: ZeropsProjectsPage,
  frame: "page",
  states: overviewFixtures,
});
