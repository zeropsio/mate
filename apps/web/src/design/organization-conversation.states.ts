export default {
  title: "A conversation opened from a notification",
  area: "Conversation",
  states: [
    { id: "opening", label: "Its organization opens first" },
    { id: "not-a-member", label: "The person left its organization" },
  ],
} as const;
