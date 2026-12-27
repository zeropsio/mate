export default {
  title: "Mate Settings voice",
  area: "Settings",
  states: [
    { id: "no-key", label: "No key yet" },
    { id: "checking", label: "The key is being checked" },
    { id: "refused", label: "OpenAI refused the key" },
    { id: "weak", label: "The key may not use the voice model" },
    { id: "mine", label: "The person's own key" },
    { id: "no-language", label: "A key without a language" },
    { id: "refused-later", label: "OpenAI no longer accepts the kept key" },
    { id: "limit-later", label: "The kept key reached its spending limit" },
    { id: "chief", label: "A Chief's key refused: the page over its conversation" },
    { id: "other", label: "Another person's key" },
    { id: "reader", label: "No key, read by a colleague who does not run the Mate" },
    { id: "ownerless", label: "No key, on a Mate nobody owns yet" },
  ],
} as const;
