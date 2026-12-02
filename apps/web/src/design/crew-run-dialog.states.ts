export default {
  title: "Crew run dialog",
  area: "Panels",
  states: [
    { id: "plan", label: "A crew on a plan" },
    { id: "metered", label: "A crew on an API key" },
    { id: "mixed", label: "A crew on both" },
  ],
} as const;
