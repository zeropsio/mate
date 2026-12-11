import { commandMenuFixtures, KitCommandMenuNote } from "./command-menu.fixtures";
import states from "./command-menu.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: KitCommandMenuNote,
  frame: "page",
  states: commandMenuFixtures,
});
