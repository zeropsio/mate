/** The pointer over the conversation's foot: what waits on the reader here, and the way to it. */
export default {
  title: "Waiting pointer",
  area: "Conversation",
  states: [
    { id: "none", label: "Nothing waits: no pointer" },
    { id: "one-vault", label: "A vault ask waits further up" },
    { id: "several", label: "Three wait: the count, each press the next" },
    { id: "long-title", label: "One waits, its title cut to the pointer's room" },
  ],
} as const;
