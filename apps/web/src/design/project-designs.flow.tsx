import { defineFlow } from "./mount";
import { ProjectHome, type ProjectHomeProps } from "./project-home.flow";
import { projectDesignsFixtures } from "./project-home.fixtures";
import states from "./project-designs.states";

/** The project's page with its designs: how many, and HQ slow, away or not read them yet. */
export default defineFlow<(typeof states.states)[number], ProjectHomeProps>(states, {
  frame: "page",
  states: projectDesignsFixtures,
  view: ProjectHome,
});
