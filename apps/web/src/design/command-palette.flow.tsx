import { OpenCommandPaletteDialog } from "~/components/CommandPalette";

import { commandPaletteFixtures, type CommandPaletteProps } from "./command-palette.fixtures";
import states from "./command-palette.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], CommandPaletteProps>(states, {
  view: OpenCommandPaletteDialog,
  frame: "popover",
  states: commandPaletteFixtures,
});
