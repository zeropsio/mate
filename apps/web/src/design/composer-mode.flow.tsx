import type { ComponentProps } from "react";
import { ComposerModeView } from "~/components/chat/ComposerModeView";
import type { ComposerMode } from "~/components/chat/composerMode.logic";

import { composerModeFixtures } from "./composer-mode.fixtures";
import states from "./composer-mode.states";
import { defineFlow } from "./mount";

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof ComposerModeView>,
  ComposerMode
>(states, {
  view: ComposerModeView,
  frame: "conversation",
  states: composerModeFixtures,
});
