import { ZeropsNewMateHost } from "~/components/zerops/ZeropsNewMateHost";

import { addMateFixtures, type AddMateProps } from "./add-mate.fixtures";
import states from "./add-mate.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], AddMateProps>(states, {
  view: ZeropsNewMateHost,
  frame: "page",
  states: addMateFixtures,
});
