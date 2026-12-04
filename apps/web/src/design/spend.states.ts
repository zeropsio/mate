export default {
  title: "Billing spend chart",
  area: "Settings",
  states: [
    { id: "default", label: "Compute and model tokens" },
    { id: "loaded-today", label: "First day with spend" },
    { id: "loaded-zero", label: "No spend" },
  ],
} as const;
