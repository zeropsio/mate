import {
  DesignInspector,
  type DesignInspectorProps,
} from "~/components/zerops/designs/inspector/DesignInspector";
import type { InspectorSelection } from "~/components/zerops/designs/inspector/inspector.logic";

import {
  ASSETS,
  PARTS,
  recordEdit,
  recordPreview,
  SELECTIONS,
  THEMES,
  TOKENS,
  USED_COLORS,
  USED_FONTS,
} from "./inspector.fixtures";
import { PAINT_SECTIONS } from "./inspector.paint.fixtures";
import states from "./inspector.states";
import { defineFlow } from "./mount";

const ignore = () => {};

const looking = (selection: InspectorSelection, mayEdit = true): DesignInspectorProps => ({
  selection,
  parts: PARTS,
  tokens: TOKENS,
  themes: THEMES,
  usedColors: USED_COLORS,
  usedFonts: USED_FONTS,
  assets: ASSETS,
  mayEdit,
  onEdit: recordEdit,
  onPreview: recordPreview,
  onSelect: ignore,
  onGoToComponent: ignore,
  onCloseCard: ignore,
  onRenameProp: ignore,
  onChange: ignore,
  onBackFromCard: null,
  themeText: null,
  slotSuggestions: () => [],
  onDetach: ignore,
  slot: PAINT_SECTIONS,
});

export default defineFlow<(typeof states.states)[number], DesignInspectorProps>(states, {
  view: DesignInspector,
  frame: "page",
  states: {
    frame: looking(SELECTIONS.frame),
    none: looking(SELECTIONS.none),
    screen: looking(SELECTIONS.screen),
    text: looking(SELECTIONS.text),
    long: looking(SELECTIONS.long),
    image: looking(SELECTIONS.image),
    instance: looking(SELECTIONS.instance),
    definition: looking(SELECTIONS.definition),
    several: looking(SELECTIONS.several),
    free: looking(SELECTIONS.free),
    gradient: looking(SELECTIONS.gradient),
    "look-only": looking(SELECTIONS.frame, false),
  },
});
