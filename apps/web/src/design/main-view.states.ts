export default {
  title: "Chat and Board switch",
  area: "Conversation",
  states: [
    { id: "all-in-chat", label: "Every Board ask belongs to this Mate" },
    { id: "more-on-board", label: "Another Mate's ask and a failed release arrive" },
  ],
} as const;
