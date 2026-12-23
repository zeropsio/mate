import { DesignCanvas } from "~/components/zerops/designs/canvas/DesignCanvas";

import { canvasScene, PLAYED_HOME, PLAYED_HOME_PHONE } from "./canvas.fixtures";
import states from "./canvas.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: DesignCanvas,
  frame: "page",
  states: {
    drawing: canvasScene("drawing"),
    selected: canvasScene("selected"),
    several: canvasScene("several"),
    many: canvasScene("many"),
    fonts: canvasScene("fonts"),
    empty: canvasScene("empty"),
    starting: { ...canvasScene("empty"), starting: "Juno is starting" },
    away: canvasScene("away"),
    gone: canvasScene("gone"),
    "look-only": canvasScene("look-only"),
    slow: canvasScene("slow"),
    ledger: canvasScene("ledger"),
    "sixty-long": canvasScene("sixty-long"),
    rows: canvasScene("rows"),
    grain: canvasScene("grain"),
    words: canvasScene("words"),
    "use-words": canvasScene("use-words"),
    tidied: canvasScene("tidied"),
    notes: canvasScene("notes"),
    "notes-drawing": canvasScene("notes-drawing"),
    system: canvasScene("system"),
    "system-components": canvasScene("system-components"),
    "system-apart": canvasScene("system-apart"),
    "system-unread": canvasScene("system-unread"),
    played: { ...canvasScene("rows"), playing: PLAYED_HOME },
    "played-phone": { ...canvasScene("rows"), playing: PLAYED_HOME_PHONE },
  },
});
