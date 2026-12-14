/** The pointer over the conversation's foot: the vault values that wait here, and the way to one. */
export default {
  title: "Waiting pointer",
  area: "Conversation",
  states: [
    { id: "none", label: "No value waits: no pointer" },
    { id: "one-vault", label: "A vault value waits further up" },
    { id: "two-vault", label: "Two vault values wait: the count, each press the next" },
    { id: "long-title", label: "One waits, its name cut to the pointer's room" },
  ],
} as const;
