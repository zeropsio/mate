import type { FlowStates } from "./mount";

export default {
  title: "Project Places",
  area: "Projects",
  states: [
    {
      id: "nursery-stages-places",
      label: "Nursery Demo: Production, a Stage, then Dev with three Mates",
    },
    { id: "nursery-places", label: "Nursery Demo: Production, a Stage, then Add a Stage" },
    {
      id: "mateweb-places",
      label: "Mate Web: Production outside Mate, no Stage, six Mates",
    },
    { id: "p2team-places", label: "p2-team: live, a Git Stage, one Mate" },
    { id: "xyz-places", label: "xyz: Production's release failed" },
    { id: "p2empty-places", label: "p2-empty: not live, no Stage, no Mates" },
    {
      id: "shopdoor-places",
      label: "A shop beside its API: Production names no front door, Stage's isn't public",
    },
  ],
} as const satisfies FlowStates;
