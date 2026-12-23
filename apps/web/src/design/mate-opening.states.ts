export default {
  title: "A Mate's page on its way",
  area: "Conversation",
  states: [
    { id: "opening", label: "Opening the conversation" },
    { id: "refused", label: "Opening, refused by HQ with words" },
    { id: "reconnecting", label: "The Mate cannot be reached" },
    { id: "address-unreachable", label: "Online with an unreachable address" },
  ],
} as const;
