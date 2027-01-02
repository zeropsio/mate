import type { FlowStates } from "./mount";

export default {
  title: "Open an app",
  area: "Projects",
  states: [
    { id: "one-app", label: "One app: the list all the same, its one address in it" },
    { id: "twelve-apps", label: "Twelve apps: the list, searched by name" },
    { id: "change-twelve", label: "A change on twelve parts: those it changed, then the rest" },
    { id: "seven-addresses", label: "An app with seven addresses: a line each" },
    { id: "long-names", label: "Long names and addresses: they break to a second line, never cut" },
    { id: "main-beside", label: "A reply's own apps, then its Mate's" },
    { id: "building", label: "Nothing up yet: what builds, with its clock" },
    { id: "asleep", label: "Asleep: opening wakes it" },
    { id: "stopped", label: "Stopped: its line starts it" },
    {
      id: "start-refused",
      label: "Stopped, and HQ refuses its start: press Start, the list says why",
    },
    { id: "didnt-build", label: "One app didn't build, the other opens" },
  ],
} as const satisfies FlowStates;
