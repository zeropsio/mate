import { CommandPalette } from "~/components/CommandPalette";
import { CommandPaletteDialog } from "~/components/CommandPaletteDialog";

import { commandPaletteFixtures, type CommandPaletteProps } from "./command-palette.fixtures";
import states from "./command-palette.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], CommandPaletteProps>(states, {
  view: CommandPalette,
  frame: "popover",
  states: commandPaletteFixtures(CommandPaletteDialog),
});
