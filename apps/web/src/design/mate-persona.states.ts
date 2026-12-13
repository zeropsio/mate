export default {
  title: "Mate Settings persona",
  area: "Settings",
  states: [
    { id: "default", label: "No persona" },
    { id: "kept", label: "A template in use, its written text kept" },
    { id: "read", label: "A colleague reads it" },
  ],
} as const;
