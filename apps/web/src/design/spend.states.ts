export default {
  id: "spend",
  title: "Spend",
  area: "Settings",
  states: [
    { id: "default", label: "Running", shows: "loaded" },
    { id: "loading", label: "Reading", shows: "loading" },
    { id: "loaded-today", label: "Set up today", shows: "loaded" },
    { id: "loaded-zero", label: "No spend", shows: "loaded" },
    { id: "unknown", label: "Spend unknown", shows: "unknown" },
  ],
} as const;
