export default {
  title: "Conversation",
  area: "Conversation",
  states: [
    { id: "watcher", label: "Watching a teammate's conversation" },
    { id: "change-refused", label: "A draft opened after a refusal" },
    { id: "change-unresolved", label: "A draft the Mate couldn't prepare for review" },
  ],
} as const;
