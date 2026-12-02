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
    "P-hidden": { state: "P-hidden" },
    "P-view": { state: "P-view" },
    "P-review": { state: "P-review" },
    "P-review-3": { state: "P-review-3" },
    "P-colleague": { state: "P-colleague" },
    "P-list": { state: "P-list" },
    "P-inventory-only": { state: "P-inventory-only" },
    "P-working-drafts": { state: "P-working-drafts" },
    "P-list-offline": { state: "P-list-offline" },
    "single-working-draft": { state: "single-working-draft" },
    "release-making": { state: "release-making" },
    "release-running": { state: "release-running" },
    "release-rollback": { state: "release-rollback" },
    "P-panel": reviewDetail("P-panel"),
    "P-comments": reviewDetail("P-comments"),
    "open-long-conversation": reviewDetail("open-long-conversation"),
  },
});
