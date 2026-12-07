/** A crew piece's row on the work card's Build: what stopped it, and a run of one piece. */
export default {
  title: "Crew pieces",
  area: "Work",
  states: [
    { id: "piece-stopped", label: "A builder stopped mid-way" },
    { id: "one-piece", label: "A run of one piece builds" },
    { id: "one-piece-accept", label: "A run of one piece to accept" },
  ],
} as const;
