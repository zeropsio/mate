import { ZeropsNewProjectComingPage } from "~/components/zerops/ZeropsNewProjectComingPage";

import { stopped } from "./coming.fixtures";
import states from "./coming.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ZeropsNewProjectComingPage,
  frame: "page",
  states: { stopped },
});
