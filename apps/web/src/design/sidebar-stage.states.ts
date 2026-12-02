export default {
  title: "Stage deploys in the sidebar",
  area: "Menu",
  states: [
    { id: "deploying", label: "A change deploying to Stage" },
    { id: "failed", label: "A change that missed Stage while a previous version serves" },
  ],
} as const;
