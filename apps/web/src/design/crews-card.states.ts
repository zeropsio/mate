/**
 * The crews' card under the top bar, from the crew's side, beside the same crew on its task's card
 * in the conversation: one crew at its task in every state it stands in, then a Mate's several.
 */
export default {
  title: "Crews card",
  area: "Crew",
  states: [
    {
      id: "crews-at-work",
      group: "At its task",
      label: "Building, one piece checked, two to come",
    },
    { id: "crews-asks", group: "At its task", label: "A builder asks you, its choices as presses" },
    { id: "crews-review", group: "At its task", label: "Pieces wait for your review" },
    {
      id: "crews-review-waits",
      group: "At its task",
      label: "Its reviewer has three: one waits for the lead, two not begun",
    },
    { id: "crews-stopped", group: "At its task", label: "A piece broke: why, and its way on" },
    { id: "crews-paused", group: "At its task", label: "Paused, with Resume" },
    { id: "crews-planning", group: "At its task", label: "Its lead plans, no piece yet" },
    { id: "crews-plan", group: "At its task", label: "The plan waits for your Accept" },
    { id: "crews-long", group: "At its task", label: "A plan of 54 pieces" },
    { id: "crews-all-in", group: "At its task", label: "Every piece in, two dropped on the way" },
    { id: "crews-small", group: "At its task", label: "A lead and one builder on three pieces" },
    { id: "crews-sheet", group: "At its task", label: "The same crew in its work's own sheet" },
    { id: "crews-watch", group: "At its task", label: "A colleague's crew: no press" },
    { id: "crews-several", group: "Several crews", label: "One at work, one up next, one free" },
    { id: "crews-rest", group: "At rest", label: "One crew with no task" },
  ],
} as const;
