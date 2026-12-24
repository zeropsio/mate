/** The reader pressed Merge, then opened another Mate: the app says it and offers Undo there. */
export default {
  title: "Merge taken back",
  area: "Review",
  states: [
    { id: "elsewhere", label: "Proposal: another Mate's conversation, #2 still merging" },
    { id: "elsewhere-taken-back", label: "Proposal: Undo pressed there" },
    { id: "elsewhere-today", label: "Today: nothing is said there" },
  ],
} as const;
