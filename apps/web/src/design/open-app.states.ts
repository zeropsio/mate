import type { FlowStates } from "./mount";

export default {
  title: "Open an app",
  area: "Projects",
  states: [
    { id: "one-app", label: "One app: Open, its one address behind the arrow" },
    { id: "twelve-apps", label: "Twelve apps: the list, searched by name" },
    { id: "change-twelve", label: "A change on twelve parts: those it changed, then the rest" },
    { id: "seven-addresses", label: "An app with seven addresses: a line each" },
    { id: "main-beside", label: "A run's own parts, then those that run its Mate's main" },
    { id: "building", label: "Building: held, the build's clock behind the arrow" },
    { id: "asleep", label: "Asleep: opening wakes it" },
    { id: "stopped", label: "Stopped: the same button starts it" },
    { id: "start-refused", label: "A start HQ refused: why, where the list says it" },
    { id: "didnt-build", label: "Another app didn't build: a red dot on the arrow" },
    { id: "failed", label: "The app itself didn't build: held" },
  ],
} as const satisfies FlowStates;
