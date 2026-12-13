import type { FlowStates } from "./mount";

export default {
  title: "Mate links",
  area: "Projects",
  states: [
    { id: "main-running", label: "Main's preview runs main: its tile opens it" },
    { id: "main-building", label: "Main's preview builds main again: a tile with nothing to open" },
    {
      id: "main-failed",
      label: "Main's preview did not build: a crossed tile with nothing to open",
    },
    { id: "two-parts", label: "Two parts: one runs main, one builds it" },
    {
      id: "no-main",
      label: "No main's preview yet: only a Draft's dev copy runs, which stays its task's",
    },
  ],
} as const satisfies FlowStates;
