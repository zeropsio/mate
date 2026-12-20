import type { FlowStates } from "./mount";

export default {
  title: "A Mate's merged app",
  area: "Projects",
  states: [
    { id: "current", label: "Up to date: its tiles, and its tasks" },
    { id: "behind", label: "Out of date: Update brings it to the newest merged code" },
    { id: "building", label: "Building main: its tile says so" },
    { id: "failed", label: "A part didn't build: its tile says so" },
    { id: "none", label: "Nothing merged yet: one line, and its tasks" },
    { id: "no-address", label: "Up to date with no address: one line says it runs" },
    { id: "eight-parts", label: "Eight parts: the front door, three more, then +N" },
    { id: "github", label: "Kept on GitHub: which branch there it calls main, per repository" },
    { id: "github-one", label: "One repository kept on GitHub, its main there is press" },
  ],
} as const satisfies FlowStates;
