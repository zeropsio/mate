export default {
  title: "A crewmate's conversation",
  area: "Crew",
  states: [
    { id: "builder", label: "A builder: two pieces, a brief, words and notes in between" },
    { id: "building", label: "A builder at its piece" },
    { id: "notes", label: "Every note of the crew's own" },
    { id: "sent-back", label: "Work sent back, its check failed, its files clash" },
    { id: "reviewer", label: "A reviewer, asked by the lead" },
    { id: "lead", label: "The lead: its task, a report, a question, a stop" },
    { id: "mate", label: "The Mate: a crewmate asks, a piece needs its Draft" },
    { id: "errands", label: "The Mate: what its crew asked of it, one under way" },
    { id: "no-lead", label: "A crew nobody leads: a piece with no brief, and one with" },
  ],
} as const;
