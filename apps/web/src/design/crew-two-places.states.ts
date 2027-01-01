/** One crew at its task in the two places that draw it, side by side: the crews' card and the task's. */
export default {
  title: "A crew at its task, card and top bar",
  area: "Crew",
  states: [
    { id: "two-setup", group: "Before a plan", label: "Setting up: the builders' copies coming" },
    { id: "two-planning", group: "Before a plan", label: "Its lead plans" },
    { id: "two-plan", group: "Before a plan", label: "The plan waits for your Accept" },
    { id: "two-begun", group: "At work", label: "Accepted: one of five has begun" },
    { id: "two-small", group: "At work", label: "A lead and one builder on three pieces" },
    { id: "two-building", group: "At work", label: "Three builders on a short plan" },
    { id: "two-seven", group: "At work", label: "Five builders, a long plan" },
    { id: "two-one-ended", group: "At work", label: "A piece is done and its builder waits" },
    { id: "two-checks", group: "At work", label: "Nobody's turn runs, a built piece's check does" },
    { id: "two-long", group: "At work", label: "A plan of 54 pieces" },
    { id: "two-question", group: "At work", label: "A crewmate asks you" },
    { id: "two-held", group: "At work", label: "A usage limit holds one" },
    { id: "two-paused", group: "At work", label: "Paused" },
    { id: "two-wrapping", group: "At work", label: "Every piece in: its lead wraps up" },
    {
      id: "two-between-turns",
      group: "At work",
      label: "Every piece in, between two of its lead's turns",
    },
    { id: "two-review", group: "At work", label: "A piece waits for your review" },
    { id: "two-broke", group: "At work", label: "A limit holds all of them" },
    {
      id: "two-stuck",
      group: "At work",
      label: "A piece could not start: its reason and its way on",
    },
    { id: "two-ended", group: "Ended", label: "Stopped with work left" },
  ],
} as const;
