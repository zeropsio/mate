import type { FlowStates } from "./mount";

export default {
  title: "A Mate's merged app",
  area: "Projects",
  states: [
    { id: "open", label: "The merged app needs a service" },
    { id: "declined", label: "Create after Not now" },
    { id: "creating", label: "Zerops is creating the service" },
    { id: "viewer", label: "Only the owner can answer here" },
    { id: "current", label: "Up to date: its tiles, and its tasks" },
    { id: "behind", label: "Out of date: Update brings it to the newest merged code" },
    { id: "building", label: "Building main: its tile says so" },
    { id: "failed", label: "A part didn't build: its tile says so" },
    { id: "none", label: "Nothing merged yet: one line, and its tasks" },
    { id: "no-address", label: "Up to date with no address: one line says it runs" },
    { id: "eight-parts", label: "Eight parts: the front door, three more, then +N" },
    { id: "github", label: "Kept on GitHub: which branch there it calls main, per repository" },
    { id: "github-one", label: "One repository kept on GitHub, its main there is press" },
    {
      id: "github-no-part",
      label:
        "Code kept on GitHub and pushed there, no part set up yet: the first Draft sets one up",
    },
  ],
} as const satisfies FlowStates;
