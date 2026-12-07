/** The indicator above the composer: who waits in this conversation, how many, and which way. */

/** What waits in the one card on screen. */
const inView = [
  { id: "p3-draft", label: "One Draft waits, its card in view" },
  { id: "p8-left", label: "Work left before a Draft" },
  { id: "p23-plan", label: "The lead's plan waits" },
  { id: "p36-asks", label: "A piece asks" },
  { id: "p38-three", label: "Three wait in one card" },
  { id: "p39-next", label: "One answered, two wait" },
] as const;

/** The day's end: cards further up wait too. */
const dayEnd = [
  { id: "p74-day-end", label: "Two wait further up" },
  { id: "p75-list", label: "What waits, listed" },
  { id: "p79-two-up", label: "Two wait further up, nothing here" },
  { id: "p110-nothing", label: "Nothing waits" },
  { id: "p110-one", label: "One waits, in view" },
  { id: "p74-asks", label: "A value asked here, a proposal further up" },
  { id: "p75-asks-list", label: "Asks and work, listed" },
  { id: "p98-failed", label: "A release failed, no card here" },
  { id: "unread-turns", label: "Three wait in turns not loaded, listed" },
] as const;

/** The owner's pick, "Faces and the way", in the whole window and in a narrow column. */
const pick = [
  { id: "p118-whole", label: "One above, one in view, one below" },
  { id: "p117-list", label: "The list, the next one marked" },
  { id: "p119-narrow", label: "The list in a 360 px column" },
  { id: "list-long-title", label: "The list, a title on two lines" },
] as const;

export default {
  title: "Waiting indicator",
  area: "Conversation",
  states: [...inView, ...dayEnd, ...pick],
} as const;
