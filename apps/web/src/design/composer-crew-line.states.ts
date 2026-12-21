export default {
  title: "Crew line on the composer",
  area: "Conversation",
  states: [
    { id: "one-crew", label: "One crew: two crewmates at work" },
    { id: "two-crews", label: "Two crews, one up next: the one at work, named" },
    { id: "asks", label: "A crewmate asks: what waits, and its press" },
    { id: "review", label: "A piece to review: what waits, and Review" },
    { id: "update", label: "Waits for the Mate's update" },
    { id: "colleague", label: "A colleague's Mate: the same line, no press" },
    { id: "narrow", label: "At 360: the meter folds away, the words end in …" },
    { id: "none", label: "No crew runs: nothing over the composer" },
  ],
} as const;
