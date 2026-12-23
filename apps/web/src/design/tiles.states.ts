import type { FlowStates } from "./mount";

export default {
  title: "Tiles",
  area: "Projects",
  states: [
    { id: "one-part", label: "One part: its tile alone" },
    { id: "three-parts", label: "Three parts: three tiles, no +N" },
    { id: "four-parts", label: "Four parts: the fourth gets its tile, never a +1" },
    { id: "twelve-parts", label: "Twelve parts: the front door, two more, then +9 and its pop" },
    {
      id: "change-twelve",
      label: "A change on twelve parts: the parts it changed, the rest behind +N, unchanged",
    },
    {
      id: "seven-addresses",
      label: "A part with seven addresses: its caret's pop lists five, then 2 more",
    },
    { id: "building", label: "Building: a tile with nothing to open, its meter and clock" },
    { id: "asleep", label: "Asleep: the tile wakes it as it opens" },
    { id: "start-refused", label: "A stopped part whose start HQ refused: why, under its press" },
    { id: "didnt-build", label: "Didn't build: a crossed tile with nothing to open" },
  ],
} as const satisfies FlowStates;
