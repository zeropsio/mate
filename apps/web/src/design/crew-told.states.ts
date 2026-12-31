export default {
  title: "Crew's message in a turn",
  area: "Crew",
  states: [
    { id: "T-landed-working", label: "Others' work went into the code while it builds" },
    { id: "T-landed-ended", label: "The same turn, ended" },
    { id: "T-said-working", label: "The lead writes to it while it builds" },
    { id: "T-many-working", label: "Three pieces went in at once, one with a long title" },
    { id: "T-unnamed-working", label: "Words from a crewmate who doesn't lead the crew" },
    { id: "T-mate-answers", label: "The Mate answers what it asked" },
    { id: "T-person-answers", label: "A person answers what it asked" },
  ],
} as const;
