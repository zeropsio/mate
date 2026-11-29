export default {
  id: "conversation",
  title: "Conversation",
  area: "Conversation",
  states: [
    { id: "watcher", label: "Watching a teammate's conversation" },
    { id: "change-refused", label: "A change the Mate couldn't hand over" },
  ],
} as const;
