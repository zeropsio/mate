export default {
  title: "Hand over a Mate",
  area: "Project",
  states: [
    { id: "healthy", label: "Choose another owner" },
    { id: "refused", label: "Replace a refused key" },
    { id: "chief", label: "Replace a Chief's refused key" },
  ],
} as const;
