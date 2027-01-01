/** One crew at its task in the two places that draw it, side by side: the crews' card and the task's. */
export default {
  title: "A crew at its task, card and top bar",
  area: "Crew",
  states: [
    { id: "two-setup", group: "Before a plan", label: "Setting up: the builders' copies coming" },
    { id: "two-planning", group: "Before a plan", label: "Its lead plans" },
    { id: "two-plan", group: "Before a plan", label: "The plan waits for your Accept" },
    { id: "two-small", group: "At work", label: "A lead and one builder on three pieces" },
    { id: "two-building", group: "At work", label: "Three builders on a short plan" },
    { id: "two-seven", group: "At work", label: "Five builders, a long plan" },
    { id: "two-long", group: "At work", label: "A plan of 54 pieces" },
    { id: "two-question", group: "At work", label: "A crewmate asks you" },
    { id: "two-held", group: "At work", label: "A usage limit holds one" },
    { id: "two-paused", group: "At work", label: "Paused" },
    { id: "two-wrapping", group: "At work", label: "Every piece in: its lead wraps up" },
  ],
} as const;
