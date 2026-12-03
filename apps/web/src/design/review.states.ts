export default {
  title: "Project review tags",
  area: "Review",
  states: [
    { id: "default", label: "Tags closed" },
    { id: "open-orbit", label: "Orbit open" },
    { id: "open-tea", label: "Tea open" },
    { id: "open-kettle", label: "Kettle open" },
    { id: "open-harbor", label: "Harbor open" },
    { id: "open-grove", label: "Grove open" },
    { id: "live", label: "Changes come and go" },
    { id: "P-colleague", label: "Colleague" },
    { id: "single-working-draft", label: "One working Draft" },
    { id: "P-panel", label: "Change in the Work panel" },
    { id: "P-comments", label: "Comments folded in the review sheet" },
    { id: "open-long-conversation", label: "Long discussion in the review sheet" },
  ],
} as const;
