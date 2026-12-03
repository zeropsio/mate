import { KeyboardShortcuts } from "~/components/settings/KeyboardShortcuts";

import { hostedShortcutsFixture } from "./keyboard-shortcuts.fixtures";
import states from "./keyboard-shortcuts.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: KeyboardShortcuts,
  frame: "page",
  states: { hosted: hostedShortcutsFixture },
});
