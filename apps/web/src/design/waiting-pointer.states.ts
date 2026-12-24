/** The pointer over the conversation's foot: the vault values that wait here, and the way to one. */
export default {
  title: "Waiting pointer",
  area: "Conversation",
  states: [
    { id: "none", label: "No value waits: no pointer" },
    { id: "one-vault", label: "A vault value waits further up: the arrow up" },
    { id: "below", label: "Its card lies below the view: the arrow down" },
    { id: "way-unknown", label: "Where its card lies is not known: no arrow" },
    { id: "in-view", label: "The one card that waits is in view whole: no pointer" },
    { id: "two-vault", label: "Two vault values wait: the count, each press the next" },
    { id: "long-title", label: "One waits, its name cut to the pointer's room" },
  ],
} as const;
