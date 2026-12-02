export default {
  title: "Mate notice",
  area: "Conversation",
  states: [
    { id: "N-mate", label: "Conflict repair notice" },
    { id: "N-settled", label: "Conflict notice after a merge" },
    { id: "N-dropped", label: "Conflict notice after a drop" },
    { id: "N-repair-dropped", label: "Dropped after a conflict notice" },
    { id: "N-repair-merged", label: "Merged after a conflict notice" },
    { id: "N-commented", label: "A comment told to the Mate" },
    { id: "N-setup-working", label: "Setup failure while the Mate still works" },
    { id: "N-setup-resting", label: "Setup failure offered for repair" },
  ],
} as const;
