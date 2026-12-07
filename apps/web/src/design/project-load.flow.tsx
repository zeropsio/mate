import { defineFlow } from "./mount";
import { ProjectHome, type ProjectHomeProps } from "./project-home.flow";
import { projectLoadFixtures } from "./project-home.fixtures";
import states from "./project-load.states";

/** The project's page while its reads land, each at its own time from the first frame. */
export default defineFlow<(typeof states.states)[number], ProjectHomeProps>(states, {
  frame: "page",
  states: projectLoadFixtures,
  view: ProjectHome,
});
