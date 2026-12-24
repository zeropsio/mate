export default {
  title: "Crew's message in a turn",
  area: "Crew",
  states: [
    { id: "T-landed-working", label: "Others' work went into the code while it builds" },
    { id: "T-landed-ended", label: "The same turn, ended" },
    { id: "T-said-working", label: "The lead writes to it while it builds" },
    { id: "T-many-working", label: "Three pieces went in at once, one with a long title" },
    { id: "T-unnamed-working", label: "Words from a crewmate who doesn't lead the crew" },
  ],
} as const;
