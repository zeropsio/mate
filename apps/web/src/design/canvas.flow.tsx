import {
  DesignCanvas,
  type DesignCanvasProps,
} from "~/components/zerops/designs/canvas/DesignCanvas";
import { canvasHand } from "~/components/zerops/designs/canvas/hand";

import { canvasScene, PLAYED_HOME, PLAYED_HOME_PHONE } from "./canvas.fixtures";
import states from "./canvas.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  // The canvas as the app opens it, its hand in.
  view: (props: DesignCanvasProps) => <DesignCanvas {...props} hand={canvasHand} />,
  frame: "page",
  states: {
    drawing: canvasScene("drawing"),
    "new-pages": canvasScene("new-pages"),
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
    "slow-writes": canvasScene("slow-writes"),
    "slow-colleague": canvasScene("slow-colleague"),
    ledger: canvasScene("ledger"),
    "sixty-long": canvasScene("sixty-long"),
    "twelve-long": canvasScene("twelve-long"),
    "held-free": canvasScene("held-free"),
    bench: canvasScene("bench"),
    "row-hands": canvasScene("row-hands"),
    hands: canvasScene("hands"),
    rows: canvasScene("rows"),
    opening: canvasScene("opening"),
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
    close: canvasScene("close"),
    bars: canvasScene("bars"),
    "back-beside": canvasScene("back-beside"),
    helpers: canvasScene("helpers"),
    theirs: canvasScene("theirs"),
    played: { ...canvasScene("rows"), playing: PLAYED_HOME },
    "played-phone": { ...canvasScene("rows"), playing: PLAYED_HOME_PHONE },
  },
});
