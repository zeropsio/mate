import { ZeropsGroupDetailPage } from "~/components/zerops/ProjectPage";

import { defineFlow } from "./mount";
import { projectPageFixtures, type ProjectPageProps } from "./project-page.fixtures";
import states from "./project-page.states";

export default defineFlow<(typeof states.states)[number], ProjectPageProps>(states, {
  view: ZeropsGroupDetailPage,
  frame: "page",
  states: projectPageFixtures,
});
