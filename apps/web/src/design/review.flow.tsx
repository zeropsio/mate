import { defineFlow } from "./mount";
import states from "./review.states";
import { ReviewHarness } from "./reviewHarness";

const reviewDetail = (state: string) => ({
  kind: "evidence" as const,
  props: { state },
  evidence: { viewer: { user: null, activeOrganization: null } },
});

export default defineFlow(states, {
  view: ReviewHarness,
  frame: "page",
  states: {
    default: {},
    "open-orbit": { open: "Orbit" },
    "open-tea": { open: "Tea" },
    "open-kettle": { open: "Kettle" },
    "open-harbor": { open: "Harbor" },
    "open-grove": { open: "Grove" },
    live: { open: "Orbit", live: 1500 },
    "P-colleague": { state: "P-colleague" },
    "single-working-draft": { state: "single-working-draft" },
    "P-panel": reviewDetail("P-panel"),
    "P-comments": reviewDetail("P-comments"),
    "open-long-conversation": reviewDetail("open-long-conversation"),
  },
});
