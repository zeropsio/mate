import type { FlowStates } from "./mount";

export default {
  title: "Project Mates",
  area: "Projects",
  states: [
    { id: "mateweb-mates", label: "Mate Web: six Mates, one whose work stopped" },
    { id: "p2empty-mates", label: "p2-empty: no Mates yet, Add a Mate" },
    {
      id: "p2team-mates",
      label: "p2-team: automated Mate out of credit, one to sign in, one move stopped",
    },
    { id: "many-mates", label: "Twelve Mates, all yours" },
    { id: "xyz-reader-mates", label: "xyz as a Reader: no fix offered, no Add a Mate" },
  ],
} as const satisfies FlowStates;
