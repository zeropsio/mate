import type { FlowStates } from "./mount";

export default {
  title: "Project Overview",
  area: "Projects",
  states: [
    { id: "kanboard-overview", label: "Kanboard: live, Stage running" },
    { id: "mateweb-overview", label: "Mate Web: Production outside Mate, no Stage" },
    { id: "xyz-overview", label: "xyz: Production's release failed" },
    { id: "nebius-overview", label: "Nebius Demo: live with two addresses, no Draft can merge" },
    {
      id: "noibit-overview",
      label: "Noibit: three Drafts ready, four Previews of a many-part app",
    },
    { id: "zit-overview", label: "ZIT: Production out of reach, Stage runs what is merged" },
    { id: "p2red-overview", label: "p2-red: both places failed, no address" },
    { id: "p2team-overview", label: "p2-team: live, a Git Stage" },
    { id: "p2empty-overview", label: "p2-empty: not live, no Stage, no Mates" },
    { id: "many-overview", label: "Twelve Mates: five shown, then the door to the rest" },
    { id: "xyz-reader-overview", label: "xyz as a Reader: no step, no Spend" },
  ],
} as const satisfies FlowStates;
