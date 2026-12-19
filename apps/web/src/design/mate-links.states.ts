import type { FlowStates } from "./mount";

export default {
  title: "A Mate's main preview",
  area: "Projects",
  states: [
    { id: "current", label: "Up to date: its tiles, and its tasks" },
    { id: "behind", label: "Behind main: Update moves it to main's head" },
    { id: "building", label: "Building main: its tile says so" },
    { id: "failed", label: "A part didn't build: its tile says so" },
    { id: "none", label: "Nothing merged yet: one line, and its tasks" },
    { id: "no-address", label: "Up to date with no address: one line says it runs" },
    { id: "eight-parts", label: "Eight parts: the front door, three more, then +N" },
  ],
} as const satisfies FlowStates;
