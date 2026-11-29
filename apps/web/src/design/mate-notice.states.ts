export default {
  id: "mate-notice",
  title: "Mate notice",
  area: "Conversation",
  states: [
    { id: "N-mate", label: "Conflict repair notice" },
    { id: "N-settled", label: "Conflict notice after a merge" },
    { id: "N-dropped", label: "Conflict notice after a drop" },
  ],
} as const;
