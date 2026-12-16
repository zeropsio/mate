import type { FlowStates } from "./mount";

export default {
  title: "Mate links",
  area: "Projects",
  states: [
    { id: "main-running", label: "Next release, one service: its tile opens it" },
    { id: "three-parts", label: "Next release, three services: one builds main again" },
    { id: "main-building", label: "Next release builds main again: a tile with nothing to open" },
    { id: "main-failed", label: "Next release did not build: a crossed tile with nothing to open" },
    { id: "same", label: "Nothing merged since the last release: the same as live" },
    {
      id: "partly",
      label:
        "The newest release went out to three of four parts: what waits beside it and its parts",
    },
    {
      id: "first-partly",
      label: "The first release went out to three of four parts: never whole, named with its parts",
    },
    { id: "first", label: "Never released, four services: the label and a tile per service" },
    {
      id: "first-at-work",
      label:
        "Its app bar card whole: never released, a crew's task with no Draft yet, a Draft to accept",
    },
    { id: "stage", label: "The project has a Stage: the next release opens it" },
    {
      id: "no-main",
      label: "Nothing merged yet: only a Draft's dev copy runs, which stays its task's",
    },
  ],
} as const satisfies FlowStates;
