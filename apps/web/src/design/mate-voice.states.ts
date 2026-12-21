export default {
  title: "Mate Settings voice",
  area: "Settings",
  states: [
    { id: "no-key", label: "No key yet" },
    { id: "adding", label: "Adding a key" },
    { id: "mine", label: "The person's own key" },
    { id: "other", label: "Another person's key" },
    { id: "refused", label: "OpenAI no longer accepts the key" },
    { id: "reader", label: "A colleague who does not run the Mate reads it" },
  ],
} as const;
