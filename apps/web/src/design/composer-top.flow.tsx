import { ComposerStandInDock } from "~/components/chat/ComposerStandIn";

import { contextArchiveDock } from "./composer-top.fixtures";
import states from "./composer-top.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ComposerStandInDock,
  frame: "page",
  states: { "context-archive": contextArchiveDock },
});
