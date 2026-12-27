/**
 * How far a crew is on its task, in every place that says it, told from one run: the top bar's
 * pill, the card it opens, the task's card, the Crew tab, the menu's row and the overview's line.
 */
export default {
  title: "How far a crew is",
  area: "Crew",
  states: [
    { id: "far-nothing", group: "At its task", label: "Nothing done yet, two being built" },
    { id: "far-review", group: "At its task", label: "Three in review, none done" },
    { id: "far-some", group: "At its task", label: "Two done, two in review" },
    { id: "far-waits", group: "At its task", label: "One waits for you" },
    { id: "far-paused", group: "At its task", label: "Paused" },
    { id: "far-all", group: "At its task", label: "Every piece done" },
    { id: "far-one", group: "At its task", label: "A task of one piece" },
    { id: "far-twelve", group: "At its task", label: "Twelve pieces" },
  ],
} as const;
